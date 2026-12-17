import { BRANCHES, PREFIX, type IExperiment } from './experiment';

/** Data extension point the Telemetry palette answers with exposures and conversions per branch. */
export const RESULTS_POINT = 'mosetta.experiment-results';
/** Raw events, the only source that keeps attributes, are kept for 14 days. */
export const RESULT_WINDOWS = ['24h', '7d', '14d'] as const;
const WINDOW_WORDS: Readonly<Record<string, string>> = { '24h': '24\u00A0hours', '7d': '7\u00A0days', '14d': '14\u00A0days' };

export interface IResultsQuery {
  readonly window: string;
  readonly goal?: string;
  readonly experiments: readonly { readonly reference: string; readonly branches: readonly string[] }[];
}

export interface IBranchResult {
  readonly branch: string;
  readonly exposures: number;
  readonly visitors: number;
  readonly conversions: number | null;
}

export interface IExperimentResult {
  readonly reference: string;
  readonly status: string;
  readonly branches: readonly IBranchResult[];
  readonly comparison?: { readonly liftPp: number | null; readonly significant: boolean | null };
}

export interface IResults {
  readonly window: string;
  readonly goals: readonly string[];
  readonly results: readonly IExperimentResult[];
}

/** Branches that receive traffic, in slot order. Without any, A and B keep their history visible. */
export function liveBranches(item: IExperiment): readonly string[] {
  const live = BRANCHES.filter((branch) => item.weights[branch] > 0);
  return live.length ? live : ['A', 'B'];
}

/** One request for the whole screen: every experiment of the list, one period and, optionally, one goal. */
export function resultsQuery(window: string, goal: string | undefined, items: readonly IExperiment[]): IResultsQuery {
  return {
    window,
    ...(goal ? { goal } : {}),
    experiments: items.map((item) => ({ reference: PREFIX + item.key, branches: liveBranches(item) })),
  };
}

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function count(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function branchOf(value: unknown): IBranchResult | null {
  if (!record(value) || typeof value.branch !== 'string') return null;
  const exposures = count(value.exposures);
  const visitors = count(value.visitors);
  if (exposures === null || visitors === null) return null;
  // Without a goal, or for a branch the goal query did not reach, conversions are null.
  if (value.conversions != null && count(value.conversions) === null) return null;
  return { branch: value.branch, exposures, visitors, conversions: count(value.conversions) };
}

/** The provider's answer, or null when it is missing, failed or malformed. The page never guesses. */
export function resultsOf(data: unknown): IResults | null {
  if (!record(data) || typeof data.window !== 'string' || !Array.isArray(data.results)) return null;
  const goals = Array.isArray(data.goals) ? data.goals.filter((goal): goal is string => typeof goal === 'string') : [];
  const results: IExperimentResult[] = [];
  for (const value of data.results) {
    if (!record(value) || typeof value.reference !== 'string' || typeof value.status !== 'string') return null;
    if (value.status === 'unavailable') {
      results.push({ reference: value.reference, status: value.status, branches: [] });
      continue;
    }
    const parsed = Array.isArray(value.branches) ? value.branches.map(branchOf) : [];
    if (!parsed.length || parsed.some((branch) => branch === null)) return null;
    const comparison = record(value.comparison) ? value.comparison : undefined;
    if (value.comparison !== undefined && !comparison) return null;
    const { liftPp, significant } = comparison ?? {};
    const sound = comparison === undefined || (liftPp === null || typeof liftPp === 'number' && Number.isFinite(liftPp))
      && (significant === null || typeof significant === 'boolean');
    if (!sound) return null;
    results.push({
      reference: value.reference,
      status: value.status,
      branches: parsed as readonly IBranchResult[],
      ...(comparison ? { comparison: { liftPp: liftPp as number | null, significant: significant as boolean | null } } : {}),
    });
  }
  return { window: data.window, goals, results };
}

/** A conversion rate with one decimal, or a dash without visitors. */
export function percent(conversions: number, visitors: number): string {
  return visitors ? String(Math.round((conversions / visitors) * 1000) / 10) : '—';
}

/** One sentence a reader can act on. A small sample is called small; no branch is called the winner. */
export function resultNote(result: IExperimentResult, window: string, goal: string | undefined): string {
  const words = WINDOW_WORDS[window] ?? window;
  switch (result.status) {
    case 'no-data':
      return `No exposures in the last ${words} yet. One is counted each time a visitor is shown a page with this experiment. QA preview links are excluded.`;
    case 'low-sample':
      return `Small sample: a branch has fewer than 100 exposed visitors${goal ? ' or 30 conversions' : ''}. The difference is not meaningful yet.`;
    case 'unavailable':
      return 'Results are unavailable for this experiment right now.';
    default:
      break;
  }
  if (!goal) return 'Enough visitors to compare. Choose a goal event to measure conversion.';
  const [baseline, candidate] = result.branches;
  if (!baseline || !candidate || baseline.conversions === null || candidate.conversions === null) {
    return 'Conversion is not available for this goal yet.';
  }
  const before = percent(baseline.conversions, baseline.visitors);
  const after = percent(candidate.conversions, candidate.visitors);
  const lift = result.comparison?.liftPp;
  const lead = lift === undefined || lift === null ? '' : ` (${lift > 0 ? '+' : ''}${lift}\u00A0pp)`;
  const verdict = result.comparison?.significant === true ? 'The difference is statistically significant at 95%.'
    : 'The difference is within noise at 95%.';
  return `${candidate.branch} converts ${after}% against ${before}% for ${baseline.branch}${lead}. ${verdict}`;
}
