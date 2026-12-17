import { DocumentCollection, withStoreErrors } from '@mosetta/db-kit';
import type { IDatabase } from '@mosetta/server-action/server';
import { allocate, choose, eligible } from './allocation';
import { PREFIX, type IAssignments, type IExperiment, type ISelection } from './experiment';

interface IEntry {
  rule: IExperiment;
  slots: string;
}

const UNAVAILABLE = { code: 'EXPERIMENTS_UNAVAILABLE', message: 'The experiment store is unavailable.' } as const;

export class ExperimentStore {
  private readonly items: DocumentCollection<IEntry>;

  constructor(db: IDatabase, private readonly project: string) {
    this.items = new DocumentCollection<IEntry>(db, {
      table: 'mosetta_experiments',
      migrationName: '@mosetta/experiments/definitions-v1',
      columns: { id: 'experiment_key', data: 'definition' },
      extraColumns: [{ name: 'slots', definition: 'TEXT NOT NULL CHECK(length(slots) = 100)', valueOf: (entry) => entry.slots }],
      idOf: (entry) => entry.rule.key,
      revisionOf: (entry) => entry.rule.revision,
      withRevision: (entry, revision) => ({ ...entry, rule: { ...entry.rule, revision } }),
      codec: {
        encode: (entry) => JSON.stringify(entry.rule),
        decode: (raw, row) => ({ rule: JSON.parse(raw) as IExperiment, slots: String(row.slots) }),
      },
      conflictError: { code: 'EXPERIMENT_CONFLICT', message: 'This key is taken or the experiment changed. Reload to review it.' },
      unavailableError: UNAVAILABLE,
    });
  }

  async list(): Promise<IExperiment[]> {
    return (await this.items.list(this.project)).items.map((entry) => entry.rule);
  }

  save(input: IExperiment): Promise<IExperiment> {
    return withStoreErrors(UNAVAILABLE.code, UNAVAILABLE.message, async () => {
      const current = input.revision ? await this.items.get(this.project, input.key) : null;
      const previous = current?.rule.revision === input.revision ? current.slots : '';
      return (await this.items.save(this.project, { rule: input, slots: allocate(input.weights, previous) })).rule;
    });
  }

  async select({ missingIds, visitorId, requestContext }: ISelection): Promise<IAssignments> {
    const entries = await this.items.getMany(this.project, missingIds.map((id) => id.slice(PREFIX.length)));
    const variants: IAssignments['variants'] = {};
    await Promise.all(entries.map(async ({ rule, slots }) => {
      if (!eligible(rule, requestContext)) return;
      variants[PREFIX + rule.key] = { branch: await choose(rule, slots, visitorId), ttlSec: rule.ttlSec };
    }));
    return { variants };
  }
}
