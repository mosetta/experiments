import { useState, type FormEvent } from 'react';
import { Button, Input, Select } from '@mosetta/ui';
import { useServerActionCall } from '@mosetta/react/server-action';
import { AUDIENCES, BRANCHES, DEVICES, KEY, PREFIX, STATUSES, UTM_KEYS, type IExperiment } from '../../src/experiment';
import { saveToken } from '../../src/tokens';

export function newExperiment(): IExperiment {
  return {
    key: '', revision: 0, status: 'draft', salt: crypto.randomUUID(), ttlSec: 300,
    weights: { A: 50, B: 50, C: 0 }, audience: 'any', device: 'any', countries: [],
    languages: [], utmKey: 'utm_campaign', utmValue: '',
  };
}

function Choice<T extends string>({ label, values, value, change }: {
  label: string; values: readonly T[]; value: T; change: (next: T) => void;
}) {
  return (
    <label>{label}
      <Select ariaLabel={label} value={value}
              options={values.map((entry) => ({ value: entry, label: entry }))}
              onChange={(next) => change(next as T)} />
    </label>
  );
}

function words(value: string) {
  return [...new Set(value.split(/[,\s]+/).filter(Boolean))];
}

function previewPath(value: string, key: string, branch: string): string | null {
  if (!/^\/(?![\\/])/.test(value) || /[\s\\]/.test(value)) return null;
  const path = new URL(value, 'https://preview.invalid');
  if (path.pathname.startsWith('//')) return null;
  path.searchParams.set('__exp', PREFIX + key + '=' + branch);
  return path.pathname + path.search + path.hash;
}

export function PreviewLinks({ experiment }: { experiment: string }) {
  const [target, setTarget] = useState('/');
  return (
    <section className="exp-panel">
      <h2>Preview branches</h2>
      <label>Page path
        <Input value={target} placeholder="/pricing" onChange={(event) => setTarget(event.target.value)} />
      </label>
      <div className="exp-row">
        {BRANCHES.map((branch) => {
          const href = previewPath(target, experiment, branch);
          return href && <a key={branch} href={href} target="_blank" rel="noopener noreferrer">Preview&nbsp;{branch}</a>;
        })}
        {!previewPath(target, experiment, 'A') && <p role="alert">Enter a local page path starting with /.</p>}
      </div>
      <p>Open a page that contains this switch. Preview links leave saved assignments unchanged.</p>
    </section>
  );
}

export function ExperimentForm({ initial, back }: { initial: IExperiment; back: string }) {
  const [draft, setDraft] = useState(initial);
  const [countries, setCountries] = useState(initial.countries.join(', '));
  const [languages, setLanguages] = useState(initial.languages.join(', '));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const save = useServerActionCall(saveToken);
  const total = draft.weights.A + draft.weights.B + draft.weights.C;
  const update = (patch: Partial<IExperiment>) => setDraft((record) => ({ ...record, ...patch }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving || total !== 100) return;
    setSaving(true);
    setError('');
    try {
      await save({ ...draft, countries: words(countries), languages: words(languages) });
      window.location.assign(back);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not save this experiment.');
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} aria-busy={saving} data-test-id="experiment-form">
      <fieldset disabled={saving} className="exp-stack">
        <a href={back} aria-disabled={saving} onClick={(event) => { if (saving) event.preventDefault(); }}>All experiments</a>
        <h1>{draft.revision ? draft.key : 'New experiment'}</h1>
        <section className="exp-panel">
          <div className="exp-grid">
            <label>Experiment key
              <Input required readOnly={Boolean(draft.revision)} value={draft.key} pattern={KEY.source} maxLength={64}
                     placeholder="pricing_split" data-test-id="experiment-key"
                     onChange={(event) => update({ key: event.target.value })} />
            </label>
            <Choice label="Status" values={STATUSES} value={draft.status} change={(status) => update({ status })} />
          </div>
          <p>Start the key with a lowercase letter. Use lowercase letters, digits, underscores or hyphens.
            Only running experiments assign branches.</p>
        </section>
        <section className="exp-panel">
          <h2>Traffic allocation</h2>
          <div className="exp-weights">
            {BRANCHES.map((branch) => (
              <label key={branch}>Branch {branch} (%)
                <Input type="number" required min={0} max={100} value={draft.weights[branch]}
                       data-test-id={'experiment-weight-' + branch}
                       onChange={(event) => update({ weights: { ...draft.weights, [branch]: Number(event.target.value) } })} />
              </label>
            ))}
          </div>
          {total !== 100 && <p role="alert">Weights total {total}%. Adjust them to 100%.</p>}
          <div className="exp-grid">
            <label>Assignment lifetime (seconds)
              <Input type="number" required min={1} max={31536000} value={draft.ttlSec}
                     onChange={(event) => update({ ttlSec: Number(event.target.value) })} />
            </label>
            <label>Salt
              <Input required maxLength={128} value={draft.salt} onChange={(event) => update({ salt: event.target.value })} />
            </label>
          </div>
          <p>Published pages use saved changes on the next assignment. Keep the salt to preserve cohorts.
            A new salt reshuffles visitors when their assignments expire.</p>
        </section>
        <section className="exp-panel">
          <h2>Audience</h2>
          <p>Visitors must match all active filters. Separate multiple codes with commas. Leave fields blank for everyone.</p>
          <div className="exp-grid">
            <label>Country codes
              <Input value={countries} placeholder="CA, GB" onChange={(event) => setCountries(event.target.value)} />
            </label>
            <label>Preferred languages
              <Input value={languages} placeholder="en, fr-CA" onChange={(event) => setLanguages(event.target.value)} />
            </label>
            <Choice label="Device" values={DEVICES} value={draft.device} change={(device) => update({ device })} />
            <Choice label="Sign-in" values={AUDIENCES} value={draft.audience} change={(audience) => update({ audience })} />
            <Choice label="UTM parameter" values={UTM_KEYS} value={draft.utmKey} change={(utmKey) => update({ utmKey })} />
            <label>Exact UTM value
              <Input value={draft.utmValue} maxLength={200} placeholder="spring" onChange={(event) => update({ utmValue: event.target.value })} />
            </label>
          </div>
        </section>
        {draft.revision > 0 && <PreviewLinks experiment={draft.key} />}
        {error && <p role="alert">{error}</p>}
        <footer className="wb-form-footer exp-row">
          <Button type="submit" disabled={saving || total !== 100} data-test-id="experiment-save">
            {saving ? 'Saving…' : 'Save experiment'}
          </Button>
        </footer>
      </fieldset>
    </form>
  );
}
