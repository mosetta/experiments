import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Smoke the emitted module and its real DI registration across the HTTP boundary.
export async function verifyAction(directory, palette) {
  const bundle = join(directory, 'experiments/experiments.server.mjs');
  const { default: side } = await import(pathToFileURL(bundle).href);
  const sqlite = new DatabaseSync(':memory:');
  const database = {
    async batch() { throw new Error('Unexpected batch'); },
    async migrate(steps) {
      for (const step of steps) sqlite.exec(step.sql);
      return steps.map((step) => step.name);
    },
    async query(sql, values) {
      const statement = sqlite.prepare(sql);
      const columns = statement.columns().map((column) => column.name);
      const rows = statement.all(...values).map((item) => columns.map((key) => item[key]));
      const changes = columns.length ? 0 : sqlite.prepare('SELECT changes() n').get().n;
      return { columns, rows, changes, lastRowId: 0, rowsRead: rows.length, rowsWritten: changes };
    },
  };
  const origin = 'https://shop.invalid/';
  const projectId = 'shop';
  const invoke = async (action, input, manager = false) => {
    const headers = {
      'content-type': 'application/json',
      'x-mosetta-project-access': JSON.stringify({ projectId, scopeIds: ['common'] }),
    };
    if (manager) headers['x-mosetta-identity'] = JSON.stringify({ may: [{ projectId, permission: '*', scopeId: '*' }] });
    const url = origin + 'api/server-action/' + palette + '/experiments/server/' + action;
    const request = new Request(url, { method: 'POST', headers, body: JSON.stringify(input) });
    return side.fetch(request, { DATABASE: database });
  };
  try {
    assert.equal((await invoke('listExperiments', {})).status, 401);
    const rule = {
      key: 'pricing_split', revision: 0, status: 'running', salt: 'pricing', ttlSec: 300,
      weights: { A: 0, B: 100, C: 0 }, audience: 'any', device: 'any', countries: [],
      languages: [], utmKey: 'utm_campaign', utmValue: '',
    };
    assert.equal((await invoke('saveExperiment', rule, true)).status, 200);
    const [id] = await (await invoke('experimentKeys', {}, true)).json();
    assert.equal(id, '@mosetta/experiments:pricing_split');
    const chosen = await invoke('selectVariants', {
      missingIds: [id], visitorId: crypto.randomUUID(), requestContext: { url: origin, authenticated: false },
    });
    assert.equal(chosen.status, 200);
    assert.deepEqual(await chosen.json(), { variants: { [id]: { branch: 'B', ttlSec: 300 } } });
  } finally {
    sqlite.close();
  }
}
