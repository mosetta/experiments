import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { verifyAction } from './verifyAction.mjs';

const read = (file) => JSON.parse(readFileSync(file, 'utf8'));

export async function verifyBuild(out) {
  const { name, version } = read('package.json');
  const dir = join(out, 'public', name + '@' + version);
  const manifest = read(join(dir, 'manifest.json'));
  assert.equal(manifest.pkg, name);
  assert.equal(manifest.release, version);
  const actual = manifest.entities.filter(e => e.reference.type === 'component').map(e => e.reference.name).sort();
  const expected = globSync('tiles/**/*.component.tsx').map(file => basename(file, '.component.tsx')).sort();
  assert.deepEqual(actual, expected);
  const pages = read(join(dir, 'site-pages.json'));
  assert.equal(pages.palette, name);
  assert.equal(pages.version, version);
  const palette = name + '@' + version;
  assert.equal(pages.entries.length, 1);
  const [entry] = pages.entries;
  assert.equal(entry.kind, 'pages');
  assert.equal(entry.document.pattern, '/workbench/experiments');
  assert.match(entry.document.reference, /^@mosetta\/editor@\d+\.\d+\.\d+\/page$/);
  assert.equal(entry.document.fallback, entry.document.reference.replace('/page', '/hostFallback'));
  const [shell] = entry.document.children;
  assert.equal(shell.reference, '@mosetta/editor@live/workbench/prefab');
  assert.equal(shell.children[0].reference, palette + '/experiments');
  const component = tile => manifest.entities.find(e => e.id === palette + '/' + tile + '/component');
  assert.equal(component('experimentsLink').extendsSlot.target, 'workbench.sidebar.links');
  const server = read(join(out, 'private', palette, 'manifest.json'));
  const actions = server.entities.find(e => e.id === palette + '/experiments/server').offers.actions;
  assert.deepEqual(actions.map(action => action.name).sort(), [
    'experimentKeys', 'listExperiments', 'saveExperiment', 'selectVariants',
  ]);
  assert.deepEqual(actions.find(action => action.name === 'selectVariants').provides, ['mosetta.variant.selector']);
  for (const action of actions) {
    assert.equal(action.input.additionalProperties, false);
    assert.deepEqual(action.capabilities, []);
  }
  await verifyAction(join(out, 'private', palette), palette);
  assert.equal(component('experiments').private, true);
  assert.deepEqual(component('VariantSwitch').variantSlotSwitch, {
    settingKey: 'experiment', defaultBranchKey: 'defaultBranch',
  });
}
