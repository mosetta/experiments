import { ServerActionToken } from '@mosetta/server-action/core';
import type { IAssignments, IExperiment, ISelection } from './experiment';

const serverModuleName = 'experiments';
const tags = ['@mosetta/experiments'];
export const listToken = new ServerActionToken<{}, IExperiment[]>({ serverModuleName, actionName: 'listExperiments', tags });
export const keysToken = new ServerActionToken<{}, string[]>({ serverModuleName, actionName: 'experimentKeys', tags });
export const saveToken = new ServerActionToken<IExperiment, IExperiment>({
  serverModuleName, actionName: 'saveExperiment', invalidates: tags,
});
export const selectToken = new ServerActionToken<ISelection, IAssignments>({ serverModuleName, actionName: 'selectVariants' });
