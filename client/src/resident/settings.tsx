import { useStore } from './net';
import { prefs, setPrefs } from './prefs';
import { AppLinks } from './pwa';

const hours = Array.from({ length: 24 }, (_, h) => h);
const fmt = (h: number) => `${String(h).padStart(2, '0')}:00`;

/** Everything here is stored on this phone only. */
export function Settings() {
  const p = useStore(prefs);
  const Row = ({ label, hint, children }: { label: string; hint?: string; children: any }) => <div class="srow"><div><b>{label}</b>{hint && <small>{hint}</small>}</div><div class="sctl">{children}</div></div>;
  const Sw = ({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) => <button class={`sw ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => set(!on)}><i /></button>;
  return (<div class="pane settings">
    <h4>Reading</h4>
    <Row label="Text size"><div class="seg" role="group" aria-label="Text size">{(['s', 'm', 'l'] as const).map((t) => <button key={t} class={p.text === t ? 'on' : ''} aria-pressed={p.text === t} onClick={() => setPrefs({ text: t })}>{t === 's' ? 'Small' : t === 'm' ? 'Normal' : 'Large'}</button>)}</div></Row>
    <Row label="Reduce motion" hint="Calmer 3D world, no animated effects"><Sw on={p.reduce} set={(v) => setPrefs({ reduce: v })} label="Reduce motion" /></Row>
    <h4>Pop-ups</h4>
    <Row label="Big moments"><Sw on={p.pop.moments} set={(v) => setPrefs({ pop: { ...p.pop, moments: v } })} label="Pop-ups for big moments" /></Row>
    <Row label="Discoveries"><Sw on={p.pop.finds} set={(v) => setPrefs({ pop: { ...p.pop, finds: v } })} label="Pop-ups for discoveries" /></Row>
    <Row label="Announcements and wonders"><Sw on={p.pop.news} set={(v) => setPrefs({ pop: { ...p.pop, news: v } })} label="Pop-ups for announcements" /></Row>
    <Row label="New polls"><Sw on={p.pop.polls} set={(v) => setPrefs({ pop: { ...p.pop, polls: v } })} label="Pop-ups for polls" /></Row>
    <h4>Sound and feel</h4>
    <Row label="Buzz on big moments" hint="Where your phone supports it"><Sw on={p.haptics} set={(v) => setPrefs({ haptics: v })} label="Vibration" /></Row>
    <Row label="Quiet hours" hint="No pop-ups, sound or buzzing in this window"><Sw on={p.quiet.on} set={(v) => setPrefs({ quiet: { ...p.quiet, on: v } })} label="Quiet hours" /></Row>
    {p.quiet.on && <Row label="From / to"><span class="hrs"><select aria-label="Quiet from" value={p.quiet.from} onChange={(e) => setPrefs({ quiet: { ...p.quiet, from: Number((e.target as HTMLSelectElement).value) } })}>{hours.map((h) => <option key={h} value={h}>{fmt(h)}</option>)}</select> to <select aria-label="Quiet to" value={p.quiet.to} onChange={(e) => setPrefs({ quiet: { ...p.quiet, to: Number((e.target as HTMLSelectElement).value) } })}>{hours.map((h) => <option key={h} value={h}>{fmt(h)}</option>)}</select></span></Row>}
    <h4>Phone alerts and the app</h4>
    <p class="note">Alerts that reach you when the app is closed, and adding it to your home screen. <AppLinks /></p>
    <p class="note small">These settings live on this phone only. The owner panel has its own controls.</p>
  </div>);
}
