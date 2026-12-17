import { CallerFetchError } from '@mosetta/server-action/core';
import type { IDatabase } from '@mosetta/server-action/server';
import { allocate, choose, eligible } from './allocation';
import { PREFIX, type IAssignments, type IExperiment, type ISelection } from './experiment';

const migrations = [{
  name: '@mosetta/experiments/definitions-v1',
  sql: `CREATE TABLE IF NOT EXISTS mosetta_experiments (
    project_id TEXT NOT NULL, experiment_key TEXT NOT NULL,
    revision INTEGER NOT NULL, definition TEXT NOT NULL, slots TEXT NOT NULL CHECK(length(slots) = 100),
    PRIMARY KEY (project_id, experiment_key)
  );`,
}];

interface IRow {
  definition: string;
  slots: string;
}

export class ExperimentStore {
  constructor(private readonly db: IDatabase, private readonly project: string) {}

  private async run<T>(operation: () => Promise<T>): Promise<T> {
    try {
      await this.db.migrate(migrations);
      return await operation();
    } catch (error) {
      if (error instanceof CallerFetchError) throw error;
      throw new CallerFetchError(503, 'EXPERIMENTS_UNAVAILABLE', 'The experiment store is unavailable.');
    }
  }

  list(): Promise<IExperiment[]> {
    return this.run(async () => {
      const { results } = await this.db.prepare(
        'SELECT definition FROM mosetta_experiments WHERE project_id = ? ORDER BY experiment_key',
      ).bind(this.project).all<{ definition: string }>();
      return results.map(({ definition }) => JSON.parse(definition) as IExperiment);
    });
  }

  save(input: IExperiment): Promise<IExperiment> {
    return this.run(async () => {
      const saved = { ...input, revision: input.revision + 1 };
      const previous = input.revision && await this.db.prepare(
        'SELECT slots FROM mosetta_experiments WHERE project_id = ? AND experiment_key = ? AND revision = ?',
      ).bind(this.project, input.key, input.revision).first<string>('slots');
      const slots = allocate(input.weights, previous || '');
      const update = this.db.prepare(`UPDATE mosetta_experiments SET revision = ?, definition = ?, slots = ?
        WHERE project_id = ? AND experiment_key = ? AND revision = ?`);
      const create = this.db.prepare(`INSERT INTO mosetta_experiments (revision, definition, slots, project_id, experiment_key)
        VALUES (?, ?, ?, ?, ?) ON CONFLICT(project_id, experiment_key) DO NOTHING`);
      const values = [saved.revision, JSON.stringify(saved), slots, this.project, input.key];
      const result = await (input.revision ? update.bind(...values, input.revision) : create.bind(...values)).run();
      if (!result.meta.changes) {
        throw new CallerFetchError(409, 'EXPERIMENT_CONFLICT', 'This key is taken or the experiment changed. Reload to review it.');
      }
      return saved;
    });
  }

  select({ missingIds, visitorId, requestContext }: ISelection): Promise<IAssignments> {
    return this.run(async () => {
      const keys = missingIds.map((id) => id.slice(PREFIX.length));
      const { results } = await this.db.prepare(`SELECT definition, slots FROM mosetta_experiments
        WHERE project_id = ? AND experiment_key IN (SELECT value FROM json_each(?))`)
        .bind(this.project, JSON.stringify(keys)).all<IRow>();
      const variants: IAssignments['variants'] = {};
      await Promise.all(results.map(async ({ definition, slots }) => {
        const rule = JSON.parse(definition) as IExperiment;
        if (!eligible(rule, requestContext)) return;
        const branch = await choose(rule, slots, visitorId);
        variants[PREFIX + rule.key] = { branch, ttlSec: rule.ttlSec };
      }));
      return { variants };
    });
  }
}
