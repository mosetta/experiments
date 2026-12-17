/**
 * @ui-surface workbench.experiments — Experiment management
 * @ui-case workbench.experiments.rollout — Edit traffic weights, audience filters and QA links
 * @ui-case workbench.experiments.results — Read exposures and conversions of each branch for a period and a goal
 */
import { useState } from 'react';
import { defineComponentSide, useIsPreviewMode, useRoute } from '@mosetta/react';
import { useServerAction } from '@mosetta/react/server-action';
import '@mosetta/ui/base.css';
import '@mosetta/ui/button.css';
import '@mosetta/ui/input.css';
import '@mosetta/ui/select.css';
import '@mosetta/ui/platform-theme.css';
import { BRANCHES, PREFIX, type IExperiment } from '../../src/experiment';
import { listToken } from '../../src/tokens';
import { ExperimentForm, newExperiment } from './form';
import { ExperimentResults, ResultTable, useExperimentResults } from './results';
import '../../src/controls.css';
import './experiments.css';

function NewExperiment({ back }: { back: string }) {
  const [initial] = useState(newExperiment);
  return <ExperimentForm initial={initial} back={back} />;
}

function Summary({ item, path, results }: {
  item: IExperiment; path: string; results: ReturnType<typeof useExperimentResults>;
}) {
  const result = results.state === 'ready' ? results.results?.results.find(({ reference }) => reference === PREFIX + item.key) : undefined;
  return (
    <article className="exp-panel" data-test-id="experiment-card">
      <div className="exp-row">
        <h2>{item.key}</h2>
        <span className="exp-status" data-status={item.status}>{item.status}</span>
      </div>
      <div className="exp-bar" aria-hidden="true">
        {BRANCHES.map((branch) => <span key={branch} style={{ width: item.weights[branch] + '%' }} />)}
      </div>
      <div className="exp-row">
        {BRANCHES.map((branch) => <span key={branch}>{branch}&nbsp;{item.weights[branch]}%</span>)}
        <a href={path + '?edit=' + item.key} aria-label={'Edit ' + item.key}>Edit</a>
      </div>
      {result && <ResultTable result={result} item={item} window={results.window} goal={results.goal} />}
    </article>
  );
}

function ExperimentList({ items, path }: { readonly items: readonly IExperiment[]; readonly path: string }) {
  const results = useExperimentResults(items);
  return (
    <>
      <ExperimentResults results={results} />
      <div className="exp-cards">
        {items.map((item) => <Summary item={item} key={item.key} path={path} results={results} />)}
      </div>
    </>
  );
}

function Workspace() {
  const route = useRoute();
  const path = route?.path ?? '/workbench/experiments';
  const query = new URLSearchParams(route?.search ?? '');
  const list = useServerAction({ token: listToken, input: {} });
  if (list.isError()) return <p role="alert">{list.serverError.message || 'Could not open experiments.'}</p>;
  if (!list.isSuccess()) return <p role="status">Loading experiments…</p>;
  if (query.has('new')) return <NewExperiment back={path} />;
  if (query.has('edit')) {
    const item = list.serverData.find(({ key }) => key === query.get('edit'));
    return item ? <ExperimentForm key={item.key} initial={item} back={path} />
      : <p role="alert">Experiment unavailable. <a href={path}>All experiments</a></p>;
  }
  return (
    <>
      <header className="exp-row">
        <h1>Experiments</h1>
        <a className="exp-new" href={path + '?new'} data-test-id="experiment-new">New experiment</a>
      </header>
      {!list.serverData.length && (
        <section className="exp-panel">
          <h2>Compare two or three branches</h2>
          <p>Create a draft, add a VariantSwitch to your page and fill its slots.
            Publish the page once. You can then change traffic weights here.</p>
        </section>
      )}
      <ExperimentList items={list.serverData} path={path} />
    </>
  );
}

const workspace = {
  private: true,
  defaultSettings() { return {}; },
  Component() {
    return (
      <div className="dui-root exp-controls exp-workspace" data-test-id="experiments">
        {useIsPreviewMode() ? <h1>Experiments</h1> : <Workspace />}
      </div>
    );
  },
};

export default defineComponentSide(workspace);
