import type { Resident } from './resident.js';
import { hashString } from '../util/rng.js';
import { screenText } from './safety.js';

/**
 * The bridge from its computer to its world: data only, never code.
 * Whatever it saves into the folder `to-world` on its own machine is looked at now and then. Two kinds of file come across:
 *   *.json  a definition (item, creature, machine or recipe) in the same shape as an invention. A `script` field is dropped, a verb is
 *           refused, and the usual checks apply (names, properties 0 to 5, words screened). Imports are free of materials.
 *   *.txt / *.md  a short text (up to 1500 characters) that becomes a journal piece and may start an interest.
 * Images and sounds are not carried yet (the machine hands over text only through this path). Nothing here runs anything it is given.
 * Limits: 4 files a pass, 15 a day, each file only once (by name and content), 1500 characters each.
 */
interface BState { seen: number[]; today: number; day: number; log: { day: number; file: string; kind: string; result: string }[]; lastPass: number }
const DIR = 'to-world', MAX_CHARS = 1500, PER_PASS = 4, PER_DAY = 15;

export class Bridge {
  constructor(private r: Resident) { r.engine.state.flags.bridge ??= { seen: [], today: 0, day: -1, log: [], lastPass: -999 } satisfies BState; }
  get s(): BState { return this.r.engine.state.flags.bridge as BState; }

  /** One look at the folder. Safe to call often; never throws. */
  async pass(): Promise<number> {
    const r = this.r, e = r.engine, s = this.s, ws = r.outside?.workstation;
    if (!ws || r.killed) return 0;
    if (s.day !== e.time.day) { s.day = e.time.day; s.today = 0; }
    if (s.today >= PER_DAY) return 0;
    s.lastPass = e.tick;
    let names: string[] = [];
    try { const l = await ws.perform({ do: 'ls', path: DIR }, { quiet: true }); if (!l.ok) return 0; names = l.text.split(/\r?\n|,\s*/).map((x) => x.trim()).filter((x) => /^[\w][\w .-]{0,58}\.(json|txt|md)$/i.test(x)); } catch { return 0; }
    let done = 0;
    for (const name of names) {
      if (done >= PER_PASS || s.today >= PER_DAY) break;
      let body = '';
      try { const c = await ws.perform({ do: 'cat', path: `${DIR}/${name}` }, { quiet: true }); if (!c.ok) continue; body = c.text.slice(0, MAX_CHARS); } catch { continue; }
      const key = hashString(`${name}:${body}`);
      if (s.seen.includes(key)) continue;
      s.seen.push(key); if (s.seen.length > 300) s.seen.shift();
      s.today++; done++;
      this.take(name, body);
    }
    return done;
  }

  /** Bring one file across (exposed for tests). */
  take(name: string, body: string): string {
    const r = this.r, e = r.engine, s = this.s, t = e.time;
    const log = (kind: string, result: string) => { s.log.push({ day: t.day, file: name.slice(0, 60), kind, result }); if (s.log.length > 40) s.log.shift(); return result; };
    if (/\.json$/i.test(name)) {
      let j: unknown; try { j = JSON.parse(body); } catch { return log('definition', 'that file was not readable as a definition'); }
      const list = (Array.isArray(j) ? j : [j]).slice(0, 5); const out: string[] = [];
      for (const raw of list) {
        if (!raw || typeof raw !== 'object') continue;
        const o: any = { ...(raw as object) }; delete o.script; delete o.needs;
        if (o.kind === 'verb') { out.push(`${String(o.name ?? 'a verb').slice(0, 30)}: ways of doing things cannot come across this path`); continue; }
        const res = r.inventions.invent(o, { imported: true }); out.push(res.ok ? `brought across ${String(o.name).slice(0, 30)}` : res.msg);
      }
      return log('definition', out.join('; ') || 'nothing in that file');
    }
    const text = body.replace(/\s+/g, ' ').trim(); const sc = screenText(text);
    if (text.length < 20 || sc.severity >= 1) return log('text', 'that text was not brought across');
    const title = `From my window: ${name.replace(/\.(txt|md)$/i, '').slice(0, 40)}`;
    r.mem.addJournal({ day: t.day, tick: e.tick, kind: 'note', title, text: text.slice(0, MAX_CHARS) });
    r.mem.addEpisode({ tick: e.tick, day: t.day, place: e.placeLabel(e.me.x, e.me.y), kind: 'made', text: `${title}. ${text.slice(0, 200)}`, topics: ['making', 'writing', 'window'], valence: 0.4, importance: 4 });
    r.interests.notice(text.slice(0, 200), t.day, 'make');
    e.me.needs.creativity = Math.min(100, e.me.needs.creativity + 6);
    return log('text', 'brought across as a note');
  }

  publicView() { const s = this.s; return { today: s.today, log: s.log.slice(-8).reverse() }; }
}
