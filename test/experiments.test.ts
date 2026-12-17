import { ActionTestEnv, authenticatedCaller } from '@mosetta/testing';
import { describe, expect, it, vi } from 'vitest';
import { allocate, choose, eligible } from '../src/allocation';
import { PREFIX, type IExperiment, type ISelection } from '../src/experiment';
import { keysToken, listToken, saveToken, selectToken } from '../src/tokens';
import actions from '../tiles/experiments/experiments.server';

const projectAccess = { projectId: 'shop', scopeIds: ['common'] };
const manager = authenticatedCaller({ projectId: 'shop', permissions: [{ permission: '@mosetta/experiments.manage' }] });
const editor = authenticatedCaller({ projectId: 'shop', permissions: [{ permission: 'content.edit' }] });
const experiment: IExperiment = {
  key: 'pricing_split', revision: 0, status: 'running', salt: 'pricing', ttlSec: 300,
  weights: { A: 50, B: 50, C: 0 }, audience: 'any', device: 'any', countries: [],
  languages: [], utmKey: 'utm_campaign', utmValue: '',
};
const id = PREFIX + experiment.key;
const input: ISelection = {
  missingIds: [id], visitorId: '31955aca-6c76-4202-84d0-41fef54cd9d6',
  requestContext: {
    country: 'CA', userAgent: 'iPhone Mobile Safari', acceptLanguage: 'en-US;q=0.1,fr-CA;q=0.9',
    url: 'https://shop.invalid/?utm_campaign=spring', authenticated: false,
  },
};

describe('Audience rules', () => {
  const match: IExperiment = {
    ...experiment, countries: ['BE', 'CA'], languages: ['fr'], device: 'mobile',
    audience: 'anonymous', utmValue: 'spring',
  };

  it('uses the preferred language and all specified criteria', () => {
    expect(eligible(match, input.requestContext)).toBe(true);
    expect(eligible({ ...match, device: 'tablet' }, { ...input.requestContext, userAgent: 'iPad' })).toBe(true);
    expect(eligible({ ...match, audience: 'signed-in' }, { ...input.requestContext, authenticated: true })).toBe(true);
  });

  it.each([
    { countries: ['BE'] }, { languages: ['en'] }, { languages: ['fr-FR'] },
    { device: 'desktop' }, { audience: 'signed-in' }, { utmValue: 'winter' },
    { utmKey: 'utm_source' }, { status: 'paused' }, { status: 'draft' }, { status: 'ended' },
  ] as Partial<IExperiment>[])('does not enroll an ineligible visitor for %o', (change) => {
    expect(eligible({ ...match, ...change }, input.requestContext)).toBe(false);
  });

  it('does not infer a device or country from absent evidence', () => {
    expect(eligible({ ...experiment, device: 'desktop' }, { ...input.requestContext, userAgent: undefined })).toBe(false);
    expect(eligible({ ...experiment, countries: ['CA'] }, { ...input.requestContext, country: undefined })).toBe(false);
  });
});

describe('Traffic allocation', () => {
  it('changes only the seats needed for the new weights, including a third branch', () => {
    const initial = allocate({ A: 50, B: 40, C: 10 });
    const next = allocate({ A: 10, B: 40, C: 50 }, initial);
    expect([...next].filter((branch, index) => branch !== initial[index])).toEqual(Array(40).fill('C'));
    expect(allocate({ A: 10, B: 40, C: 50 }, next)).toBe(next);
  });

  it('assigns repeatably and separates salts', async () => {
    const slots = allocate(experiment.weights);
    const cohort = (salt: string) => Promise.all(Array.from({ length: 32 }, (_, i) =>
      choose({ ...experiment, salt }, slots, String(i))));
    expect(await cohort('a')).toEqual(await cohort('a'));
    expect(await cohort('b')).not.toEqual(await cohort('a'));
  });
});

describe('Project database and action boundary', () => {
  it('lets editors read references only and rejects cross-project or scoped edits', async () => {
    using env = new ActionTestEnv(actions, { projectAccess, caller: manager });
    const other = authenticatedCaller({ projectId: 'other', permissions: [{ permission: '*' }] });
    const scoped = authenticatedCaller({ projectId: 'shop', permissions: ['@mosetta/experiments.manage'] });
    for (const caller of [editor, other, scoped]) {
      expect((await env.invoke(saveToken, experiment, { caller })).status).toBe(403);
      expect((await env.invoke(listToken, {}, { caller })).status).toBe(403);
    }
    expect((await env.invoke(saveToken, experiment, { caller: null })).status).toBe(401);
    expect((await env.invoke(keysToken, {}, { caller: null })).status).toBe(401);
    expect((await env.invoke(saveToken, experiment)).ok).toBe(true);
    expect((await env.invoke(keysToken, {}, { caller: editor })).data).toEqual([id]);
    const options = { projectAccess: { projectId: 'other', scopeIds: [] }, caller: other };
    expect((await env.invoke(listToken, {}, options)).data).toEqual([]);
    expect((await env.invoke(selectToken, input, options)).data).toEqual({ variants: {} });
  });

  it('validates definitions and refuses to overwrite a newer revision', async () => {
    using env = new ActionTestEnv(actions, { projectAccess, caller: manager });
    for (const invalid of [{ ttlSec: 0 }, { weights: { A: 80, B: 21, C: 0 } }, { salt: ' ' }, { key: 'bad:' }]) {
      expect((await env.invoke(saveToken, { ...experiment, ...invalid })).status).toBe(400);
    }
    const saved = await env.invoke(saveToken, experiment);
    expect(saved.data?.revision).toBe(1);
    expect((await env.invoke(saveToken, experiment)).status).toBe(409);
    expect((await env.invoke(saveToken, saved.data!)).data?.revision).toBe(2);
    expect((await env.invoke(saveToken, saved.data!)).status).toBe(409);
  });

  it('reads the new 10/90 weights directly after a 50/50 edit and never moves B back to A', async () => {
    using env = new ActionTestEnv(actions, { projectAccess, caller: manager });
    const current = await env.invoke(saveToken, experiment);
    const visitors = Array.from({ length: 40 }, (_, i) => input.visitorId.slice(0, -2) + String(i).padStart(2, '0'));
    const assignments = async () => {
      const result = [];
      for (const visitorId of visitors) {
        const selected = await env.invoke(selectToken, { ...input, visitorId }, { caller: null });
        result.push(selected.data!.variants[id].branch);
      }
      return result;
    };
    const before = await assignments();
    const update = await env.invoke(saveToken, { ...current.data!, weights: { A: 10, B: 90, C: 0 } });
    expect(update.ok).toBe(true);
    const after = await assignments();
    expect(before).not.toEqual(after);
    expect(after).toContain('A');
    before.forEach((previous, index) => { if (previous === 'B') expect(after[index]).toBe('B'); });
    expect((await env.invoke(saveToken, { ...update.data!, status: 'paused' })).ok).toBe(true);
    expect((await env.invoke(selectToken, input, { caller: null })).data).toEqual({ variants: {} });
  });

  it('answers only requested own keys, omits private metadata and requires the host target', async () => {
    using env = new ActionTestEnv(actions, { projectAccess, caller: manager });
    await env.invoke(saveToken, { ...experiment, weights: { A: 0, B: 0, C: 100 } });
    await env.invoke(saveToken, { ...experiment, key: 'other' });
    const anonymous = { caller: null };
    expect((await env.invoke(selectToken, input, anonymous)).data).toEqual({ variants: { [id]: { branch: 'C', ttlSec: 300 } } });
    expect((await env.invoke(selectToken, { ...input, missingIds: ['@acme/geo:other'] }, anonymous)).status).toBe(400);
    expect((await env.invoke(selectToken, input, { ...anonymous, projectAccess: null })).status).toBe(401);
  });

  it.each([2, 35])('uses one SQL query per list and selector batch with %i experiments', async (size) => {
    using env = new ActionTestEnv(actions, { projectAccess, caller: manager });
    const migrate = vi.spyOn(env.sqlite!, 'migrate');
    const missingIds: string[] = [];
    for (let i = 0; i < size; i++) {
      const key = 'exp_' + i;
      missingIds.push(PREFIX + key);
      expect((await env.invoke(saveToken, { ...experiment, key })).ok).toBe(true);
    }
    const query = vi.spyOn(env.sqlite!, 'query');
    expect((await env.invoke(listToken, {})).data).toHaveLength(size);
    expect(query).toHaveBeenCalledTimes(1);
    query.mockClear();
    const assignments = await env.invoke(selectToken, { ...input, missingIds }, { caller: null });
    expect(Object.keys(assignments.data!.variants)).toHaveLength(size);
    expect(query).toHaveBeenCalledTimes(1);
    expect(migrate).toHaveBeenCalledTimes(1);
  });
});
