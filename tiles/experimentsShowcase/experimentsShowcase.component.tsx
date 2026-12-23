import { useState } from 'react';
import type { ReactElement } from 'react';
import { defineComponentSide, useAddToHead, useIsPreviewMode, useSettings, useStyler } from '@mosetta/react';
import { PlatformTheme, ThemeToggle, usePlatformTheme } from '@mosetta/ui';
import '@mosetta/ui/base.css';
import '@mosetta/ui/platform-theme.css';
import './experimentsShowcase.styles.css';

export interface IExperimentsShowcaseSettings {
  readonly cabinetOrigin?: string;
  readonly docsOrigin?: string;
  readonly projectOrigin?: string;
}

const DEFAULT_SETTINGS: Required<IExperimentsShowcaseSettings> = {
  cabinetOrigin: 'https://platform.mosetta.link',
  docsOrigin: 'https://docs.mosetta.dev',
  projectOrigin: 'https://experiments.mosetta.link',
};

interface ISplitPreset {
  readonly id: string;
  readonly label: string;
  readonly a: number;
  readonly b: number;
  readonly c: number;
}

const SPLIT_PRESETS: readonly ISplitPreset[] = [
  { id: 'even', label: '50 / 50 A/B', a: 50, b: 50, c: 0 },
  { id: 'canary', label: '80 / 20 Rollout', a: 80, b: 20, c: 0 },
  { id: 'abc', label: '50 / 30 / 20 A/B/C', a: 50, b: 30, c: 20 },
  { id: 'holdout', label: '34 / 33 / 33 Split', a: 34, b: 33, c: 33 },
] as const;

const HIGHLIGHTS = [
  {
    title: 'Deterministic A/B/C Rollouts',
    body: 'Assign stable visitor variants on the server using salted hashing with zero layout flicker and zero external SDK overhead.',
  },
  {
    title: 'Audience, Geo & UTM Rules',
    body: 'Target experiments by device class, country, language, or UTM query parameters before traffic enters the split.',
  },
  {
    title: 'Visual VariantSwitch Tile',
    body: 'Drop a VariantSwitch tile onto any page to wire Branch A, B, and C content directly in the Workbench editor.',
  },
  {
    title: 'QA Override Links & Results',
    body: 'Generate one-click __exp QA preview links for any branch and inspect live conversion metrics when paired with Telemetry.',
  },
] as const;

function installHrefOf(cabinetOrigin: string, projectOrigin: string): string {
  const from = typeof window !== 'undefined' && /^https?:$/.test(window.location.protocol)
    ? window.location.origin
    : projectOrigin;
  const base = cabinetOrigin.replace(/\/+$/, '');
  return `${base}/install?${new URLSearchParams({ from, palette: '@mosetta/experiments' }).toString()}`;
}

function TrafficSplitPreview(): ReactElement {
  const [weightA, setWeightA] = useState(50);
  const [weightB, setWeightB] = useState(30);
  const weightC = Math.max(0, 100 - weightA - weightB);

  const applyPreset = (preset: ISplitPreset) => {
    setWeightA(preset.a);
    setWeightB(preset.b);
  };

  const updateA = (nextA: number) => {
    const clampedA = Math.max(0, Math.min(100, nextA));
    setWeightA(clampedA);
    if (clampedA + weightB > 100) {
      setWeightB(100 - clampedA);
    }
  };

  const updateB = (nextB: number) => {
    const maxB = 100 - weightA;
    setWeightB(Math.max(0, Math.min(maxB, nextB)));
  };

  const activePreset = SPLIT_PRESETS.find((preset) => preset.a === weightA && preset.b === weightB && preset.c === weightC)?.id;

  return (
    <section className="exsc-studio"
             aria-label="Interactive A/B/C traffic split preview"
             data-test-id="experiments-showcase-preview">
      <div className="exsc-studio__bar">
        <span className="exsc-badge">@mosetta/experiments · pricing_split · local rollout preview</span>
        <div className="exsc-studio__tabs"
             role="group"
             aria-label="Traffic split presets">
          {SPLIT_PRESETS.map((preset) => (
            <button key={preset.id}
                    type="button"
                    className={`exsc-tab${activePreset === preset.id ? ' exsc-tab--active' : ''}`}
                    data-test-id={`experiments-showcase-preset-${preset.id}`}
                    onClick={() => applyPreset(preset)}>
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      <div className="exsc-split-bar"
           role="img"
           aria-label={`Traffic split: Variant A ${weightA}%, Variant B ${weightB}%, Variant C ${weightC}%`}>
        <div className="exsc-split-bar__seg exsc-split-bar__seg--a"
             style={{ width: `${weightA}%` }} />
        <div className="exsc-split-bar__seg exsc-split-bar__seg--b"
             style={{ width: `${weightB}%` }} />
        <div className="exsc-split-bar__seg exsc-split-bar__seg--c"
             style={{ width: `${weightC}%` }} />
      </div>

      <div className="exsc-studio__grid">
        <div className="exsc-sliders">
          <label className="exsc-slider-row">
            <span className="exsc-slider-row__head">
              <span className="exsc-slider-row__label">Branch A (Control)</span>
              <span className="exsc-slider-row__value"
                    data-test-id="experiments-showcase-weight-a">{weightA}%</span>
            </span>
            <input className="exsc-range"
                   type="range"
                   min={0}
                   max={100}
                   value={weightA}
                   data-test-id="experiments-showcase-slider-a"
                   onChange={(event) => updateA(Number(event.target.value))} />
          </label>

          <label className="exsc-slider-row">
            <span className="exsc-slider-row__head">
              <span className="exsc-slider-row__label">Branch B (Annual Highlight)</span>
              <span className="exsc-slider-row__value"
                    data-test-id="experiments-showcase-weight-b">{weightB}%</span>
            </span>
            <input className="exsc-range"
                   type="range"
                   min={0}
                   max={100 - weightA}
                   value={weightB}
                   data-test-id="experiments-showcase-slider-b"
                   onChange={(event) => updateB(Number(event.target.value))} />
          </label>

          <div className="exsc-slider-row">
            <span className="exsc-slider-row__head">
              <span className="exsc-slider-row__label">Branch C (Usage-Based Tier)</span>
              <span className="exsc-slider-row__value"
                    data-test-id="experiments-showcase-weight-c">{weightC}%</span>
            </span>
            <span className="exsc-badge">Auto-balanced to keep total traffic at 100%</span>
          </div>
        </div>

        <aside className="exsc-summary"
               aria-label="Rollout allocation summary">
          <strong className="exsc-card__title">Simulated 10,000 sessions</strong>
          <div className="exsc-summary__row">
            <span>Branch A · Control</span>
            <strong className="exsc-badge">{weightA * 100} visits</strong>
          </div>
          <div className="exsc-summary__row">
            <span>Branch B · Annual</span>
            <strong className="exsc-badge">{weightB * 100} visits</strong>
          </div>
          <div className="exsc-summary__row">
            <span>Branch C · Usage tier</span>
            <strong className="exsc-badge">{weightC * 100} visits</strong>
          </div>
          <span className="exsc-badge">QA override: /pricing?__exp=@mosetta/experiments:pricing_split=B</span>
        </aside>
      </div>
    </section>
  );
}

export default defineComponentSide<IExperimentsShowcaseSettings>({
  private: true,
  Component() {
    const styler = useStyler();
    const settings = useSettings<IExperimentsShowcaseSettings>();
    const addToHead = useAddToHead();
    const isPreview = useIsPreviewMode();
    const { theme, toggleTheme } = usePlatformTheme({
      defaultTheme: 'dark',
      scope: 'site',
      storageKey: 'mosetta.site.experiments.theme',
      isolated: isPreview || undefined,
    });

    if (!isPreview) {
      addToHead('nc-theme-boot', 'script', {}, PlatformTheme.bootstrapScript({
        defaultTheme: 'dark',
        scope: 'site',
        storageKey: 'mosetta.site.experiments.theme',
      }));
    }

    const cabinetOrigin = settings.cabinetOrigin || DEFAULT_SETTINGS.cabinetOrigin;
    const docsOrigin = settings.docsOrigin || DEFAULT_SETTINGS.docsOrigin;
    const projectOrigin = settings.projectOrigin || DEFAULT_SETTINGS.projectOrigin;
    const installHref = installHrefOf(cabinetOrigin, projectOrigin);

    return (
      <div {...styler.part('root')}
           className="dui-root exsc-page"
           data-theme={theme}
           data-test-id="experiments-showcase">
        <header className="exsc-topbar">
          <div className="exsc-topbar__inner">
            <a className="exsc-brand"
               href="#top">
              <span className="exsc-brand__mark"
                    aria-hidden="true">M</span>
              <span>Mosetta Experiments</span>
              <span className="exsc-brand__tag">@mosetta/experiments</span>
            </a>
            <nav className="exsc-nav"
                 aria-label="Experiments showcase navigation">
              <a className="exsc-nav__link"
                 href={cabinetOrigin}
                 rel="noreferrer">Cabinet</a>
              <a className="exsc-nav__link"
                 href={docsOrigin}
                 rel="noreferrer">Docs</a>
              <ThemeToggle theme={theme}
                           onToggle={toggleTheme}
                           testId="experiments-showcase-theme-toggle" />
            </nav>
          </div>
        </header>

        <main id="top"
              className="exsc-main">
          <section className="exsc-hero">
            <span className="exsc-eyebrow">Official Mosetta Palette · Server-Side Experimentation</span>
            <h1 className="exsc-title">Ship A/B/C experiments and weighted rollouts without flicker.</h1>
            <p className="exsc-lead">
              Manage experiments in /workbench/experiments, target audiences by device, locale, or UTM, and switch
              page variants visually with the VariantSwitch tile.
            </p>
            <div className="exsc-actions">
              <a className="exsc-btn exsc-btn--primary"
                 data-test-id="palette-showcase-install"
                 href={installHref}>Connect to my site</a>
              <a className="exsc-btn exsc-btn--ghost"
                 href={docsOrigin}
                 rel="noreferrer">Read documentation</a>
            </div>
            <ul className="exsc-pills"
                aria-label="Included tiles and routes">
              <li className="exsc-pill">/workbench/experiments</li>
              <li className="exsc-pill">VariantSwitch tile</li>
              <li className="exsc-pill">Audience rules</li>
              <li className="exsc-pill">mosetta.variant.selector</li>
            </ul>
          </section>

          <TrafficSplitPreview />

          <section className="exsc-grid"
                   aria-label="Key capabilities">
            {HIGHLIGHTS.map((item) => (
              <article key={item.title}
                       className="exsc-card">
                <h2 className="exsc-card__title">{item.title}</h2>
                <p className="exsc-card__body">{item.body}</p>
              </article>
            ))}
          </section>

          <footer className="exsc-footer">
            <span>@mosetta/experiments · Published from its own independent project catalog</span>
            <a className="exsc-nav__link"
               href={installHref}>Connect via Install Deep-link</a>
          </footer>
        </main>
      </div>
    );
  },
  defaultSettings() {
    return DEFAULT_SETTINGS;
  },
});
