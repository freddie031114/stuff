/** The workstation's action protocol, shared by the worker (on the sandbox machine) and the client (inside the Resident). */
export type WsAction =
  | { do: 'open'; url: string }
  | { do: 'click'; link?: number; text?: string; confirm?: string }
  | { do: 'type'; field: string; text: string; vault?: boolean }
  | { do: 'submit'; confirm?: string }
  | { do: 'scroll'; dy: number }
  | { do: 'back' }
  | { do: 'read' }
  | { do: 'screenshot' }
  | { do: 'save'; name: string }
  | { do: 'download'; link: number }
  | { do: 'write_file'; path: string; text: string }
  | { do: 'read_file'; path: string }
  | { do: 'list_files' }
  | { do: 'search'; query: string }
  | { do: 'feed'; url: string }
  | { do: 'wiki'; title: string }
  | { do: 'api'; name: string; arg?: string }
  | { do: 'sh'; cmd: string; secs?: number; bg?: boolean }
  | { do: 'jobs' } | { do: 'job_log'; id: string } | { do: 'job_stop'; id: string }
  | { do: 'put'; path: string; text: string } | { do: 'cat'; path: string } | { do: 'ls'; path?: string } | { do: 'edit'; path: string; old: string; new: string }
  | { do: 'install'; via: string; pkgs: string }
  | { do: 'cron'; cmd?: string; every_min?: number; id?: string; remove?: boolean }
  | { do: 'snapshot'; name: string } | { do: 'restore'; name: string } | { do: 'reset' };

export interface WsLink { n: number; text: string; href: string }
export interface WsView { url: string; title: string; text: string; links: WsLink[]; page: number; pages: number; forms: number }
export interface WsApproval { token: string; kind: 'submit' | 'click' | 'download'; description: string; url: string; screenshot?: string }
export interface WsResult { ok: boolean; view?: WsView; needsApproval?: WsApproval; error?: string; flagged?: string[]; files?: string[]; text?: string; stopped?: boolean }
export interface WsState {
  shotNote?: string; hasShot?: boolean;
  mode: string; stopped: boolean; url: string; title: string; actionsToday: number; busy: boolean; lastActionAt: number;
  log: Array<{ ts: number; do: string; target: string; ok: boolean; note?: string }>; files: string[]; fileInfo?: Array<{ name: string; size: number; at: number }>; preflight: string[]; proxy?: { allowed: number; denied: number };
  machine?: { fakeRoot?: boolean; running: number; cron: number; diskMB: number; snapshots: string[]; site: string[]; stopped: boolean; sandbox: string; sites: { allowed: string[]; any: boolean; defaults: string[] }; shellNet: { allowed: number; denied: number } };
}

export const ACTIONS = ['open', 'click', 'type', 'submit', 'scroll', 'back', 'read', 'screenshot', 'save', 'download', 'write_file', 'read_file', 'list_files', 'search', 'feed', 'wiki', 'api', 'sh', 'jobs', 'job_log', 'job_stop', 'put', 'cat', 'ls', 'edit', 'install', 'cron', 'snapshot', 'restore', 'reset'] as const;
export function isAction(a: any): a is WsAction {
  if (!a || typeof a !== 'object' || !ACTIONS.includes(a.do)) return false;
  const s = (v: any, max = 2000) => typeof v === 'string' && v.length <= max;
  switch (a.do) {
    case 'open': return s(a.url, 600);
    case 'click': return (a.link === undefined || Number.isInteger(a.link)) && (a.text === undefined || s(a.text, 120)) && (a.confirm === undefined || s(a.confirm, 80)) && (a.link !== undefined || a.text !== undefined);
    case 'type': return s(a.field, 80) && s(a.text, 500) && (a.vault === undefined || typeof a.vault === 'boolean');
    case 'submit': return a.confirm === undefined || s(a.confirm, 80);
    case 'scroll': return Number.isFinite(a.dy);
    case 'save': return s(a.name, 80);
    case 'download': return Number.isInteger(a.link);
    case 'write_file': return s(a.path, 80) && s(a.text, 200_000);
    case 'read_file': return s(a.path, 80);
    case 'search': return s(a.query, 160);
    case 'feed': return s(a.url, 600);
    case 'wiki': return s(a.title, 160);
    case 'api': return s(a.name, 20) && (a.arg === undefined || s(a.arg, 80));
    case 'sh': return s(a.cmd, 4000) && (a.secs === undefined || Number.isFinite(a.secs)) && (a.bg === undefined || typeof a.bg === 'boolean');
    case 'job_log': case 'job_stop': return s(a.id, 12);
    case 'put': return s(a.path, 200) && s(a.text, 400_000);
    case 'cat': return s(a.path, 200);
    case 'ls': return a.path === undefined || s(a.path, 200);
    case 'edit': return s(a.path, 200) && s(a.old, 20_000) && s(a.new, 100_000);
    case 'install': return s(a.via, 8) && s(a.pkgs, 300);
    case 'cron': return (a.cmd === undefined || s(a.cmd, 4000)) && (a.id === undefined || s(a.id, 12)) && (a.every_min === undefined || Number.isFinite(a.every_min));
    case 'snapshot': case 'restore': return s(a.name, 30);
    default: return true;
  }
}
