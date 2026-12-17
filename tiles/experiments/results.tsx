import { useMemo, useState } from 'react';
import { Select } from '@mosetta/ui';
import { useExtensionPoint } from '@mosetta/react/server-action';
import type { IExperiment } from '../../src/experiment';
import {
  RESULT_WINDOWS, RESULTS_POINT, percent, resultNote, resultsOf, resultsQuery,
  type IExperimentResult, type IResults, type IResultsQuery,
} from '../../src/results';

type TResultsState = 'idle' | 'loading' | 'missing' | 'failed' | 'ready';

/** Reads every experiment of the screen in one extension point request. Without Telemetry it reports that and nothing else. */
export function useExperimentResults(items: readonly IExperiment[]) {
  const [window, setWindow] = useState('7d');
  const [goal, setGoal] = useState('');
  const input = useMemo(() => resultsQuery(window, goal || undefined, items), [goal, items, window]);
  const point = useExtensionPoint<IResultsQuery, IResults>({ point: RESULTS_POINT, input, enabled: items.length > 0 });
  const answered = point.status === 'success' ? point.results : [];
  const results = point.status === 'success' ? resultsOf(answered.find(({ ok }) => ok)?.data) : null;
  const failure = point.status === 'error' ? point.error : answered.find(({ ok }) => !ok)?.error;
  const state: TResultsState = point.status === 'success'
    ? results ? 'ready' : answered.length ? 'failed' : 'missing'
    : point.status === 'error' ? 'failed' : point.status === 'idle' ? 'idle' : 'loading';
  return { window, setWindow, goal, setGoal, goals: results?.goals ?? [], state, failure, results };
}

export function ExperimentResults({ results }: { readonly results: ReturnType<typeof useExperimentResults> }) {
  const { state, goals, window, setWindow, goal, setGoal, failure } = results;
  // Nothing to ask about yet: an empty list shows its own advice above.
  if (state === 'idle') return null;
  return (
    <section className="exp-panel" data-test-id="experiment-results" aria-busy={state === 'loading'}>
      <div className="exp-row">
        <label>Period
          <Select ariaLabel="Period" testId="experiment-results-window" value={window}
                  options={RESULT_WINDOWS.map((value) => ({ value, label: value }))} onChange={setWindow} />
        </label>
        <label>Goal event
          <Select ariaLabel="Goal event" testId="experiment-results-goal" searchable disabled={!goals.length} value={goal}
                  options={[{ value: '', label: 'Exposures only' }, ...goals.map((value) => ({ value, label: value }))]}
                  onChange={setGoal} />
        </label>
      </div>
      {state === 'loading' && <p role="status">Loading results…</p>}
      {state === 'missing' && (
        <p role="note">Telemetry is not connected for this site. Experiments keep running; results appear once the Telemetry palette is on and its collector is configured.</p>
      )}
      {state === 'failed' && (
        <p role="note">Telemetry did not answer{failure ? ` (${failure.code})` : ''}. Experiments keep running. Open the page again later.</p>
      )}
      {state === 'ready' && <p>Real exposures, counted when a visitor is shown a page with the experiment. QA preview links are excluded; a visitor is counted per day.</p>}
    </section>
  );
}

/** One row per branch. Numbers only: the note under the table says what they mean. */
export function ResultTable({ result, item, window, goal }: {
  readonly result: IExperimentResult; readonly item: IExperiment; readonly window: string; readonly goal: string;
}) {
  return (
    <>
      <div className="exp-table-wrap">
        <table className="exp-table" data-test-id="experiment-results-table">
          <thead>
            <tr>
              <th scope="col">Branch</th>
              <th scope="col">Share</th>
              <th scope="col">Exposures</th>
              <th scope="col">Visitors</th>
              {goal && <><th scope="col">Reached the goal</th><th scope="col">Conversion</th></>}
            </tr>
          </thead>
          <tbody>
            {result.branches.map((row) => (
              <tr key={row.branch} data-branch={row.branch}>
                <th scope="row">{row.branch}</th>
                <td>{item.weights[row.branch as keyof typeof item.weights] ?? 0}%</td>
                <td>{row.exposures}</td>
                <td>{row.visitors}</td>
                {goal && <><td>{row.conversions ?? '—'}</td><td>{row.conversions === null ? '—' : percent(row.conversions, row.visitors) + '%'}</td></>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="exp-note" role="note" data-status={result.status}>{resultNote(result, window, goal || undefined)}</p>
    </>
  );
}
