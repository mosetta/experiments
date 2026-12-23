// @vitest-environment jsdom
import type { IComponentSide } from '@mosetta/react';
import { SETTINGS_DRAFT_TOKEN } from '@mosetta/react/internal';
import { PARENT_DI_TOKEN } from '@mosetta/runtime/client';
import { DiContainer } from '@mosetta/di';
import switchEditor from '../tiles/VariantSwitch/VariantSwitch.editor';
import { overrideValue, renderTile } from '@mosetta/testing';
import { describe, expect, it, vi } from 'vitest';
import workspace from '../tiles/experiments/experiments.component';
import link from '../tiles/experimentsLink/experimentsLink.component';
import showcase from '../tiles/experimentsShowcase/experimentsShowcase.component';
import variantSwitch from '../tiles/VariantSwitch/VariantSwitch.component';

describe('Tile previews', () => {
  function checkPreview<T>(name: string, tile: IComponentSide<T>) {
    it.each(['palette', true] as const)(name + ' renders offline in preview %s', async (previewMode) => {
      const fetch = vi.fn().mockRejectedValue(new Error('Unexpected request in preview'));
      vi.stubGlobal('fetch', fetch);
      const errors = vi.spyOn(console, 'error');
      try {
        await using view = await renderTile(tile, { previewMode, reference: '@mosetta/experiments@0.0.2/' + name });
        await view.flush(6);
        expect(errors).not.toHaveBeenCalled();
        expect(fetch).not.toHaveBeenCalled();
        expect(view.actionCalls).toEqual([]);
        expect(view.text().trim()).toBeTruthy();
      } finally {
        errors.mockRestore();
        vi.unstubAllGlobals();
      }
    });
  }

  checkPreview('experiments', workspace);
  checkPreview('experimentsLink', link);
  checkPreview('experimentsShowcase', showcase);
  checkPreview('VariantSwitch', variantSwitch);

  it('opens the managed list and loads a single project query', async () => {
    await using view = await renderTile(workspace, { actions: { listExperiments: () => [] } });
    await view.flush(6);
    expect(view.actionCalls).toHaveLength(1);
    expect(view.text()).toContain('New experiment');
    expect(view.query('[data-test-id="experiment-new"]')?.getAttribute('href')).toContain('?new');
    expect(view.query('[data-test-id="experiment-results"]')).toBeNull();
  });
});

describe('Managed form', () => {
  const item = {
    key: 'pricing_split', revision: 1, status: 'running', salt: 'pricing', ttlSec: 300,
    weights: { A: 50, B: 50, C: 0 }, audience: 'any', device: 'any', countries: [],
    languages: [], utmKey: 'utm_campaign', utmValue: '',
  };
  const path = '/workbench/experiments';
  const route = { path, pattern: path, params: {}, query: {}, search: { edit: item.key } };

  it.each(['dark', 'light'])('edits weights, builds a QA link, and reports write conflicts in %s mode', async (theme) => {
    await using view = await renderTile(workspace, {
      actions: {
        listExperiments: () => [item],
        saveExperiment: { error: { code: 'EXPERIMENT_CONFLICT', message: 'Revision conflict' } },
      },
      route,
    });
    view.container.setAttribute('data-theme', theme);
    await view.flush(6);
    await view.input('[data-test-id="experiment-weight-A"]', '10');
    expect(view.query('[data-test-id="experiment-save"]')?.hasAttribute('disabled')).toBe(true);
    await view.input('[data-test-id="experiment-weight-B"]', '90');
    expect(view.query('[data-test-id="experiment-save"]')?.hasAttribute('disabled')).toBe(false);
    await view.input('[placeholder="/pricing"]', '//foreign.invalid');
    expect(view.query('a[target="_blank"]')).toBeNull();
    await view.input('[placeholder="/pricing"]', '/pricing?locale=en');
    const qa = new URL(view.queryAll<HTMLAnchorElement>('a[target="_blank"]')[1].href);
    expect(qa.pathname).toBe('/pricing');
    expect(qa.searchParams.get('locale')).toBe('en');
    expect(qa.searchParams.get('__exp')).toBe('@mosetta/experiments:pricing_split=B');
    await view.click('[data-test-id="experiment-save"]');
    await view.flush(6);
    expect(view.actionCalls.at(-1)).toMatchObject({
      actionName: 'saveExperiment', input: { ...item, weights: { A: 10, B: 90, C: 0 } },
    });
    expect(view.text()).toContain('Revision conflict');
    expect(view.query('fieldset')?.hasAttribute('disabled')).toBe(false);
  });
});

it('resolves experimentKeys against this release and updates the editor draft with the qualified reference', async () => {
  const parent = new DiContainer();
  const draft = { experiment: '', defaultBranch: 'A' };
  const update = vi.fn();
  const reference = '@mosetta/experiments@0.0.2/VariantSwitch';
  const id = '@mosetta/experiments:pricing_split';
  parent.registerValueOfToken(SETTINGS_DRAFT_TOKEN, {
    update, snapshot: () => draft, subscribe: () => () => {},
  });
  await using view = await renderTile({ Component: switchEditor.Component!, defaultSettings: () => draft }, {
    reference, diOverrides: [overrideValue(PARENT_DI_TOKEN, parent)],
    actions: { experimentKeys: () => [id] },
  });
  await view.flush(6);
  expect(view.actionCalls[0]).toMatchObject({
    fullId: '@mosetta/experiments@0.0.2/experiments/server', actionName: 'experimentKeys',
  });
  await view.click('[data-test-id="variant-switch-experiment"]');
  const option = view.document.querySelector('[role="option"][data-value="' + id + '"]');
  expect(option?.textContent).toBe('pricing_split');
  await view.click(option!);
  expect(update).toHaveBeenCalledWith({ experiment: id });
});
