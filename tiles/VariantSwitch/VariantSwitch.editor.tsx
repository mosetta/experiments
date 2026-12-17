/**
 * @ui-surface experiments.switch — Pick a branch selector
 * @ui-case experiments.switch.select — Read project experiment keys and edit the default
 */
import { defineEditorSide, useSettingsDraft } from '@mosetta/react/editor';
import { useServerAction } from '@mosetta/react/server-action';
import { Input, Select } from '@mosetta/ui';
import '@mosetta/ui/base.css';
import '@mosetta/ui/input.css';
import '@mosetta/ui/select.css';
import { BRANCHES, PREFIX, type ISwitchSettings, type TBranch } from '../../src/experiment';
import { keysToken } from '../../src/tokens';
import '../../src/controls.css';

export default defineEditorSide<ISwitchSettings>({
  preview: 'self',
  Component() {
    const { draft, update } = useSettingsDraft<ISwitchSettings>();
    const keys = useServerAction({ token: keysToken, input: {}, allowInPreview: true });
    const options = keys.isSuccess() ? keys.serverData.map((value) => ({ value, label: value.slice(PREFIX.length) })) : [];
    const selected = draft.experiment ?? '';
    return (
      <div className="dui-root exp-controls" data-test-id="variant-switch-editor">
        <label>Experiment
          <Select ariaLabel="Experiment" testId="variant-switch-experiment" value={selected}
                  searchable disabled={!keys.isSuccess()} dataField="experiment"
                  options={[{ value: '', label: 'Default only' }, ...options]}
                  onChange={(experiment) => update({ experiment })} />
        </label>
        {keys.isError() && <p role="alert">Could not list experiments. Check your project permissions.</p>}
        {keys.isSuccess() && !options.length && <p>Create an experiment in Workbench or enter an external selector below.</p>}
        <label>Selector reference
          <Input value={selected} placeholder="@acme/geo-kit:eu_promo" maxLength={256}
                 data-test-id="variant-switch-selector"
                 onChange={(event) => update({ experiment: event.target.value })} />
        </label>
        <label>Default branch
          <Select ariaLabel="Default branch" value={draft.defaultBranch ?? 'A'} dataField="defaultBranch"
                  testId="variant-switch-default" options={BRANCHES.map((value) => ({ value, label: value }))}
                  onChange={(value) => update({ defaultBranch: value as TBranch })} />
        </label>
      </div>
    );
  },
});
