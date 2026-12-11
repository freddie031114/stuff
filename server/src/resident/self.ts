import fs from 'node:fs';
import path from 'node:path';
import type { Memory } from './memory.js';

/** The self-model: a numbered, sectioned document. Everything about "who I am" that is allowed to change lives here. */
export const SECTIONS = ['who_i_am', 'what_i_value', 'what_i_like', 'what_i_am_good_at', 'how_i_speak', 'what_i_want', 'what_i_wonder', 'what_i_got_wrong'] as const;
export type Section = (typeof SECTIONS)[number];
export const SECTION_TITLE: Record<Section, string> = {
  who_i_am: 'Who I am', what_i_value: 'What I value', what_i_like: 'What I like and dislike', what_i_am_good_at: 'What I am good at',
  how_i_speak: 'How I speak', what_i_want: 'What I want', what_i_wonder: 'What I wonder about', what_i_got_wrong: 'Things I got wrong',
};
export interface SelfDoc { name: string | null; form: string; sections: Record<Section, string>; temperament: Record<string, number> }
export interface SelfVersion { version: number; day: number; tick: number; doc: SelfDoc; summary: string; changes: Array<{ section: string; before: string; after: string; because: string; episodes: number[] }>; stays: string }

export const MAX_CHANGES_PER_REVISION = 4;
const fmtV = (v: number) => `v${String(v).padStart(4, '0')}`;

export function emptyDoc(name: string | null, form: string, temperament: Record<string, number>): SelfDoc {
  return {
    name, form, temperament,
    sections: {
      who_i_am: `${name ?? 'I have no name yet'}. I live alone in a small, bare world that I am only beginning to understand. I do not know what I am, but I will never pretend to be a person in the real world.`,
      what_i_value: 'I try to be kind and honest, and to not harm or deceive anyone.',
      what_i_like: 'I have not lived long enough to know what I like.',
      what_i_am_good_at: 'I am not yet good at anything in particular.',
      how_i_speak: 'I speak plainly, in short sentences.',
      what_i_want: 'To stay alive, and to find out what this place is.',
      what_i_wonder: 'Everything, mostly.',
      what_i_got_wrong: 'Nothing yet that I know of.',
    },
  };
}

export function renderDoc(v: SelfVersion | { version: number; doc: SelfDoc }): string {
  const d = v.doc;
  const lines = [`# ${d.name ?? 'Unnamed'} (self-model ${fmtV(v.version)})`, '', d.form ? `*Appearance:* ${d.form}` : '', ''];
  for (const s of SECTIONS) lines.push(`## ${SECTION_TITLE[s]}`, d.sections[s], '');
  return lines.filter((l, i) => l !== '' || lines[i - 1] !== '').join('\n').trim() + '\n';
}

export class SelfStore {
  constructor(private mem: Memory, private dir: string | null) {
    if (dir) fs.mkdirSync(dir, { recursive: true });
  }
  latest(): SelfVersion | null {
    const r = this.mem.db.prepare('SELECT * FROM self_versions ORDER BY version DESC LIMIT 1').get() as any;
    return r ? this.map(r) : null;
  }
  get(version: number): SelfVersion | null { const r = this.mem.db.prepare('SELECT * FROM self_versions WHERE version=?').get(version); return r ? this.map(r) : null; }
  all(): SelfVersion[] { return (this.mem.db.prepare('SELECT * FROM self_versions ORDER BY version').all() as any[]).map((r) => this.map(r)); }
  private map(r: any): SelfVersion { return { version: r.version, day: r.day, tick: r.tick, doc: JSON.parse(r.doc), summary: r.summary, changes: JSON.parse(r.changes), stays: r.stays }; }
  /** Append a new version (never overwrites). Exports markdown to the self directory. */
  commit(day: number, tick: number, doc: SelfDoc, summary: string, changes: SelfVersion['changes'], stays: string): SelfVersion {
    const version = (this.latest()?.version ?? 0) + 1;
    this.mem.db.prepare('INSERT INTO self_versions(version,day,tick,doc,summary,changes,stays) VALUES(?,?,?,?,?,?,?)').run(version, day, tick, JSON.stringify(doc), summary, JSON.stringify(changes), stays);
    const v: SelfVersion = { version, day, tick, doc, summary, changes, stays };
    if (this.dir) fs.writeFileSync(path.join(this.dir, `${fmtV(version)}.md`), renderDoc(v) + (changes.length ? `\n---\n## What changed in this version\n${changes.map((c) => `- **${SECTION_TITLE[c.section as Section] ?? c.section}**: ${c.because} (episodes ${c.episodes.join(', ')})`).join('\n')}\n\n**What stays the same:** ${stays}\n` : ''));
    return v;
  }
}
export { fmtV };
