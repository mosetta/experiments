/**
 * @doc VariantSwitch
 *
 * Place the alternatives in slots A, B and C. The host chooses before loading
 * the children. Set the default branch for a paused or unavailable experiment.
 * Use a qualified reference like `@mosetta/experiments:pricing_split`.
 */
import { defineComponentSide, useChildren, useIsPreviewMode } from '@mosetta/react';
import type { ISwitchSettings } from '../../src/experiment';

const variantSwitch = {
  variantSlotSwitch: { settingKey: 'experiment', defaultBranchKey: 'defaultBranch' },
  defaultSettings(): ISwitchSettings { return { experiment: '', defaultBranch: 'A' }; },
  Component() {
    const a = useChildren({ slot: 'A', max: 'many' });
    const b = useChildren({ slot: 'B', max: 'many' });
    const c = useChildren({ slot: 'C', max: 'many' });
    if (useIsPreviewMode() && !a.length && !b.length && !c.length) return <span>VariantSwitch&nbsp;· A / B / C</span>;
    return <>{a}{b}{c}</>;
  },
};

export default defineComponentSide<ISwitchSettings>(variantSwitch);
