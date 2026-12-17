import { settingsOf, z } from '@mosetta/settings';
import { BRANCHES, type ISwitchSettings } from '../../src/experiment';

export const settings = settingsOf<ISwitchSettings>()(z.object({
  experiment: z.string().max(256).describe('Qualified reference, e.g. @mosetta/experiments:pricing_split'),
  defaultBranch: z.enum(BRANCHES).describe('Slot shown without an assignment'),
}).describe('Show only the selected A, B or C slot.'));
