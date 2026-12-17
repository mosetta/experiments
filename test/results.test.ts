// @vitest-environment jsdom
import { EXTENSION_POINT_CLIENT_TOKEN } from '@mosetta/runtime/client';
import type { IExtensionPointClient } from '@mosetta/runtime/client';
import { overrideValue, renderTile } from '@mosetta/testing';
import { describe, expect, it, vi } from 'vitest';
import type { IExperiment } from '../src/experiment';
import {
  RESULT_WINDOWS, RESULTS_POINT, liveBranches, percent, resultNote, resultsOf, resultsQuery,
  type IExperimentResult, type IResults,
} from '../src/results';
import workspace from '../tiles/experiments/experiments.component';

const item: IExperiment = {
  key: 'pricing_split', revision: 3, status: 'running', salt: 'pricing', ttlSec: 300,
  weights: { A: 50, B: 50, C: 0 }, audience: 'any', device: 'any', countries: [],
  languages: [], utmKey: 'utm_campaign', utmValue: '',
};
const reference = '@mosetta/experiments:pricing_split';
const goal = 'checkout.completed';
const row = (branch: string, exposures: number, visitors: number, conversions: number | null) => ({ branch, exposures, visitors, conversions });
const answer: IResults = {
  window: '7d', goals: [goal, 'exposure'],
  results: [{
    reference, status: 'ok',
    branches: [row('A', 155, 125, 36), row('B', 110, 110, 55)],
    comparison: { liftPp: 21.2, significant: true },
  }],
};

describe('Experiment results', () => {
  it('asks for the branches that receive traffic and sends one request for the whole list', () => {
    expect(liveBranches(item)).toEqual(['A', 'B']);
    expect(liveBranches({ ...item, weights: { A: 0, B: 10, C: 90 } })).toEqual(['B', 'C']);
    expect(liveBranches({ ...item, weights: { A: 0, B: 0, C: 0 } })).toEqual(['A', 'B']);
    expect(resultsQuery('7d', undefined, [item])).toEqual({
      window: '7d', experiments: [{ reference, branches: ['A', 'B'] }],
    });
    expect(resultsQuery('24h', goal, [item])).toMatchObject({ goal, window: '24h' });
    expect(resultsQuery('14d', goal, [item])).not.toHaveProperty('projectId');
    expect(RESULT_WINDOWS).toEqual(['24h', '7d', '14d']);
    expect(RESULTS_POINT).toBe('mosetta.experiment-results');
  });

  it('accepts a well-formed answer and refuses a malformed one', () => {
    expect(resultsOf(answer)).toEqual(answer);
    expect(resultsOf({ ...answer, results: [{ reference, status: 'unavailable', branches: [] }] })).toMatchObject({
      results: [{ status: 'unavailable', branches: [] }],
    });
    const result = answer.results[0]!;
    for (const broken of [
      null, [], 'x', { ...answer, window: 7 }, { ...answer, results: {} },
      { ...answer, results: [{ ...result, branches: [] }] },
      { ...answer, results: [{ ...result, branches: [row('A', -1, 5, 1)] }] },
      { ...answer, results: [{ ...result, branches: [{ branch: 'A', exposures: 'many', visitors: 5, conversions: 1 }] }] },
      { ...answer, results: [{ ...result, comparison: { liftPp: 'up', significant: true } }] },
      { ...answer, results: [{ ...result, comparison: { liftPp: 1, significant: 'yes' } }] },
    ]) {
      expect(resultsOf(broken)).toBeNull();
    }
    expect(resultsOf({ ...answer, results: [{ ...result, branches: [row('A', 5, 5, null)] }] }))
      .toMatchObject({ results: [{ branches: [{ conversions: null }] }] });
  });

  it('calls a small sample small and never names a winner', () => {
    const small: IExperimentResult = { reference, status: 'low-sample', branches: [row('A', 9, 9, 9), row('B', 90, 80, 50)] };
    expect(resultNote(small, '7d', goal)).toBe('Small sample: a branch has fewer than 100 exposed visitors or 30 conversions. The difference is not meaningful yet.');
    expect(resultNote({ ...small, status: 'no-data' }, '24h', undefined)).toContain('No exposures in the last 24\u00A0hours yet');
    expect(resultNote({ ...small, status: 'no-data' }, '24h', undefined)).toContain('QA preview links are excluded');
    expect(resultNote({ ...small, status: 'unavailable' }, '7d', undefined)).toContain('unavailable');
    expect(resultNote(answer.results[0]!, '14d', undefined)).toContain('Choose a goal event');
    expect(resultNote(answer.results[0]!, '7d', goal)).toBe(
      'B converts 50% against 28.8% for A (+21.2\u00A0pp). The difference is statistically significant at 95%.',
    );
    const noise = { ...answer.results[0]!, comparison: { liftPp: -1.5, significant: false } };
    expect(resultNote(noise, '7d', goal)).toBe('B converts 50% against 28.8% for A (-1.5\u00A0pp). The difference is within noise at 95%.');
    expect(resultNote({ ...answer.results[0]!, branches: [row('A', 500, 400, null), row('B', 5, 5, 5)] }, '7d', goal))
      .toContain('Conversion is not available');
    expect(percent(1, 3)).toBe('33.3');
    expect(percent(1, 0)).toBe('—');
  });
});

describe('Experiment results in Workbench', () => {
  function client(reply: (input: unknown) => unknown) {
    const queries: Array<{ point: string; input: unknown }> = [];
    const extension: IExtensionPointClient = {
      async query({ point, input }) {
        queries.push({ point, input });
        return { ok: true, status: 200, body: reply(input) };
      },
    };
    return { queries, overrides: [overrideValue(EXTENSION_POINT_CLIENT_TOKEN, extension)] };
  }
  const provider = (data: unknown) => ({ point: RESULTS_POINT, results: [{ palette: '@mosetta/telemetry', action: 'experimentResults', ok: true, data }] });
  const table = '[data-test-id="experiment-results-table"]';

  it('asks nothing and shows no panel while the list is empty', async () => {
    const point = client(() => ({ point: RESULTS_POINT, results: [] }));
    const errors = vi.spyOn(console, 'error');
    await using view = await renderTile(workspace, { actions: { listExperiments: () => [] }, diOverrides: point.overrides });
    await view.flush(8);
    expect(errors).not.toHaveBeenCalled();
    expect(view.text()).toContain('Compare two or three branches');
    expect(view.text()).not.toContain('Loading results');
    expect(view.query('[data-test-id="experiment-results"]')).toBeNull();
    expect(point.queries).toHaveLength(0);
  });

  it('keeps the list working and says so when no palette answers', async () => {
    const point = client(() => ({ point: RESULTS_POINT, results: [] }));
    const errors = vi.spyOn(console, 'error');
    await using view = await renderTile(workspace, { actions: { listExperiments: () => [item] }, diOverrides: point.overrides });
    await view.flush(8);
    expect(errors).not.toHaveBeenCalled();
    expect(view.text()).toContain('pricing_split');
    expect(view.text()).toContain('Telemetry is not connected for this site. Experiments keep running');
    expect(view.query(table)).toBeNull();
    expect(view.query('[data-test-id="experiment-new"]')).not.toBeNull();
    expect(point.queries).toHaveLength(1);
    expect(point.queries[0]).toMatchObject({ point: RESULTS_POINT, input: { window: '7d', experiments: [{ reference, branches: ['A', 'B'] }] } });
  });

  it.each(['dark', 'light'])('shows exposures and conversions per branch in %s mode', async (theme) => {
    const point = client((input) => provider({ ...answer, window: (input as { window: string }).window }));
    const errors = vi.spyOn(console, 'error');
    await using view = await renderTile(workspace, { actions: { listExperiments: () => [item] }, diOverrides: point.overrides });
    view.container.setAttribute('data-theme', theme);
    await view.flush(8);
    expect(errors).not.toHaveBeenCalled();
    const rows = view.queryAll(table + ' tbody tr').map((row) => row.textContent);
    expect(rows).toEqual(['A50%155125', 'B50%110110']);
    expect(view.text()).toContain('Choose a goal event to measure conversion.');
    // One goal for the whole screen: choosing it asks again with the goal and adds two columns.
    await view.click('[data-test-id="experiment-results-goal"]');
    await view.click(view.document.querySelector('[role="option"][data-value="' + goal + '"]')!);
    await view.flush(8);
    expect(point.queries.at(-1)).toMatchObject({ input: { window: '7d', goal } });
    expect(view.queryAll(table + ' tbody tr').map((row) => row.textContent)).toEqual(['A50%1551253628.8%', 'B50%1101105550%']);
    expect(view.text()).toContain('The difference is statistically significant at 95%.');
    await view.click('[data-test-id="experiment-results-window"]');
    await view.click(view.document.querySelector('[role="option"][data-value="14d"]')!);
    await view.flush(8);
    expect(point.queries.at(-1)).toMatchObject({ input: { window: '14d', goal } });
    expect(point.queries).toHaveLength(3);
  });

  it('reports a failing or malformed answer without inventing numbers', async () => {
    const broken = client(() => ({ point: RESULTS_POINT, results: [{ palette: '@mosetta/telemetry', action: 'experimentResults', ok: false, error: { code: 'COLLECTOR_NOT_CONFIGURED', message: 'No collector' } }] }));
    {
      await using view = await renderTile(workspace, { actions: { listExperiments: () => [item] }, diOverrides: broken.overrides });
      await view.flush(8);
      expect(view.text()).toContain('Telemetry did not answer (COLLECTOR_NOT_CONFIGURED). Experiments keep running.');
      expect(view.query(table)).toBeNull();
    }
    const malformed = client(() => provider({ window: '7d', results: [{ reference, status: 'ok' }] }));
    await using other = await renderTile(workspace, { actions: { listExperiments: () => [item] }, diOverrides: malformed.overrides });
    await other.flush(8);
    expect(other.text()).toContain('Telemetry did not answer.');
    expect(other.query(table)).toBeNull();
  });
});
