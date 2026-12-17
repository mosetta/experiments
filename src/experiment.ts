export const BRANCHES = ['A', 'B', 'C'] as const;
export type TBranch = typeof BRANCHES[number];
export const STATUSES = ['draft', 'running', 'paused', 'ended'] as const;
export const DEVICES = ['any', 'mobile', 'tablet', 'desktop'] as const;
export const AUDIENCES = ['any', 'anonymous', 'signed-in'] as const;
export const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'] as const;
export const PREFIX = '@mosetta/experiments:';
export const KEY = /^[a-z][a-z0-9_-]{0,63}$/;

export interface IExperiment {
  key: string;
  revision: number;
  status: typeof STATUSES[number];
  weights: Record<TBranch, number>;
  salt: string;
  ttlSec: number;
  countries: string[];
  languages: string[];
  device: typeof DEVICES[number];
  audience: typeof AUDIENCES[number];
  utmKey: typeof UTM_KEYS[number];
  utmValue: string;
}

export interface ISwitchSettings {
  experiment: string;
  defaultBranch: TBranch;
}

export interface ISelection {
  missingIds: string[];
  visitorId: string;
  requestContext: {
    country?: string;
    userAgent?: string;
    acceptLanguage?: string;
    url: string;
    authenticated: boolean;
  };
}

export interface IAssignments {
  variants: Record<string, { branch: TBranch; ttlSec: number }>;
}
