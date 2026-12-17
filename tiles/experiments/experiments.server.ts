import {
  DATABASE_TOKEN, DiInject, DiServerAction, ServerAction, defineServerSide,
  type ICreateSchema, type IDatabase, type IServerActionAccess, type IServerActionPayload,
} from '@mosetta/server-action/server';
import {
  AUDIENCES, DEVICES, KEY, PREFIX, STATUSES, UTM_KEYS,
  type IAssignments, type IExperiment, type ISelection,
} from '../../src/experiment';
import { ExperimentStore } from '../../src/store';
import { keysToken, listToken, saveToken, selectToken } from '../../src/tokens';

// Only the host can supply this target. Never infer a project from a caller's grants.
function projectOf(request: Request): string | null {
  try {
    const target = JSON.parse(request.headers.get('x-mosetta-project-access') ?? 'null') as { projectId?: unknown } | null;
    return typeof target?.projectId === 'string' && target.projectId ? target.projectId : null;
  } catch {
    // Invalid host context grants no access.
    return null;
  }
}

abstract class ExperimentAction<T, R> extends ServerAction<T, R> {
  protected store!: ExperimentStore;

  constructor(private readonly db: IDatabase, private readonly purpose: 'manage' | 'keys' | 'select') {
    super();
  }

  authorize({ request, caller }: IServerActionAccess<T>): boolean {
    const project = projectOf(request);
    if (!project) return false;
    if (this.purpose !== 'select') {
      const allowed = Array.isArray(caller?.may) && caller.may.some((grant: unknown) => {
        if (!grant || typeof grant !== 'object') return false;
        const { projectId, scopeId, permission } = grant as Record<string, unknown>;
        if (projectId !== project || scopeId !== '*') return false;
        return permission === '*' || permission === '@mosetta/experiments.manage'
          || (this.purpose === 'keys' && permission === 'content.edit');
      });
      if (!allowed) return false;
    }
    this.store = new ExperimentStore(this.db, project);
    return true;
  }
}

/** @action-case experiments.list [auth,happy] — Read project settings for management. */
@DiServerAction(listToken, { description: 'List experiments and their audience rules.', readOnly: true })
export class ListExperiments extends ExperimentAction<{}, IExperiment[]> {
  constructor(@DiInject(DATABASE_TOKEN) db: IDatabase) { super(db, 'manage'); }

  createSchema({ builder: z }: ICreateSchema) { return z.object({}).strict(); }

  action() { return this.store.list(); }
}

/** @action-case experiments.keys [auth,happy] — Editors only need the list of references. */
@DiServerAction(keysToken, { description: 'Read experiment references for VariantSwitch.', readOnly: true })
export class ExperimentKeys extends ExperimentAction<{}, string[]> {
  constructor(@DiInject(DATABASE_TOKEN) db: IDatabase) { super(db, 'keys'); }

  createSchema({ builder: z }: ICreateSchema) { return z.object({}).strict(); }

  async action() { return (await this.store.list()).map(({ key }) => PREFIX + key); }
}

/** @action-case experiments.save [auth,validation,happy,error] — Save a revision without publishing content. */
@DiServerAction(saveToken, { description: 'Create or update an experiment at the supplied revision.' })
export class SaveExperiment extends ExperimentAction<IExperiment, IExperiment> {
  constructor(@DiInject(DATABASE_TOKEN) db: IDatabase) { super(db, 'manage'); }

  createSchema({ builder: z }: ICreateSchema) {
    const percent = z.number().int().min(0).max(100);
    return z.object({
      key: z.string().regex(KEY), revision: z.number().int().nonnegative().safe(),
      status: z.enum(STATUSES),
      weights: z.object({ A: percent, B: percent, C: percent }).strict()
        .refine(({ A, B, C }) => A + B + C === 100, 'Weights must add up to 100.'),
      salt: z.string().trim().min(1).max(128), ttlSec: z.number().int().min(1).max(31536000),
      countries: z.array(z.string().toUpperCase().regex(/^[A-Z]{2}$/)).max(250),
      languages: z.array(z.string().toLowerCase().regex(/^[a-z]{2,3}(-[a-z0-9]{2,8}){0,3}$/)).max(100),
      device: z.enum(DEVICES), audience: z.enum(AUDIENCES),
      utmKey: z.enum(UTM_KEYS), utmValue: z.string().trim().max(200),
    }).strict();
  }

  action({ input }: IServerActionPayload<IExperiment>) { return this.store.save(input); }
}

/** @action-case experiments.select [validation,happy] — Return only branch and expiry for each eligible key. */
@DiServerAction(selectToken, {
  description: 'Choose branches for a batch of experiment references.',
  readOnly: true, provides: ['mosetta.variant.selector'],
})
export class SelectVariants extends ExperimentAction<ISelection, IAssignments> {
  constructor(@DiInject(DATABASE_TOKEN) db: IDatabase) { super(db, 'select'); }

  createSchema({ builder: z }: ICreateSchema) {
    return z.object({
      missingIds: z.array(z.string().regex(/^@mosetta\/experiments:[a-z][a-z0-9_-]{0,63}$/)).min(1).max(256),
      visitorId: z.string().uuid(),
      requestContext: z.object({
        country: z.string().max(8).optional(), userAgent: z.string().max(2048).optional(),
        acceptLanguage: z.string().max(2048).optional(), url: z.string().max(16384).url(), authenticated: z.boolean(),
      }).strict(),
    }).strict();
  }

  action({ input }: IServerActionPayload<ISelection>) { return this.store.select(input); }
}

export default defineServerSide({ services: [ListExperiments, ExperimentKeys, SaveExperiment, SelectVariants] });
