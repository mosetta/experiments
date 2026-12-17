import { BRANCHES, type IExperiment, type ISelection, type TBranch } from './experiment';

// Each position owns one percentage point. Keep every seat possible on an edit,
// even when both outside weights move and the middle branch stays the same size.
export function allocate(weights: IExperiment['weights'], previous = ''): string {
  const remaining = { ...weights };
  const slots = Array.from({ length: 100 }, (_, index) => {
    const branch = previous[index] as TBranch;
    if (!BRANCHES.includes(branch) || !remaining[branch]) return '';
    remaining[branch]--;
    return branch;
  });
  const available = BRANCHES.map((branch) => branch.repeat(remaining[branch])).join('');
  let index = 0;
  return slots.map((slot) => slot || available[index++]).join('');
}

function deviceOf(agent: string): IExperiment['device'] {
  if (/ipad|tablet|android(?!.*mobile)/i.test(agent)) return 'tablet';
  return /mobile|iphone|ipod|windows phone/i.test(agent) ? 'mobile' : 'desktop';
}

function preferredLanguage(header: string): string {
  let language = '';
  let quality = 0;
  for (const range of header.toLowerCase().split(',')) {
    const [tag, q = '1'] = range.trim().split(/\s*;\s*q=/);
    if (+q > quality && +q <= 1) {
      language = tag;
      quality = +q;
    }
  }
  return language;
}

export function eligible(rule: IExperiment, context: ISelection['requestContext']): boolean {
  if (rule.status !== 'running') return false;
  if (rule.audience !== 'any' && context.authenticated !== (rule.audience === 'signed-in')) return false;
  if (rule.countries.length && !rule.countries.includes(context.country?.toUpperCase() ?? '')) return false;
  if (rule.device !== 'any' && (!context.userAgent || rule.device !== deviceOf(context.userAgent))) return false;
  if (rule.languages.length) {
    const language = preferredLanguage(context.acceptLanguage ?? '');
    if (!rule.languages.some((tag) => language === tag || language.startsWith(tag + '-'))) return false;
  }
  return !rule.utmValue || new URL(context.url).searchParams.get(rule.utmKey) === rule.utmValue;
}

// Independent per experiment. No visitor identifiers or exposure log are stored.
export async function choose(rule: IExperiment, slots: string, visitorId: string): Promise<TBranch> {
  const bytes = new TextEncoder().encode(JSON.stringify([rule.key, rule.salt, visitorId]));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return slots[new DataView(hash).getUint32(0) % 100] as TBranch;
}
