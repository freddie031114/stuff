import { Worker } from 'node:worker_threads';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { newQuickJSWASMModuleFromVariant, type QuickJSWASMModule, type QuickJSContext } from 'quickjs-emscripten-core';
// the wasm is embedded in this variant, so it bundles into a single file and needs no file access
import variant from '@jitl/quickjs-singlefile-mjs-release-sync';

/**
 * A script sandbox for things the Resident invents. Scripts run inside QuickJS (compiled to WebAssembly): a separate JavaScript engine with
 * no files, no network, no process, no modules and no clock of its own. The only way out is a handful of host functions that do not act on
 * anything themselves: they just *record a request* (say this, give that, nudge this feeling). The caller validates and caps those requests.
 *   hard limits: 50 ms of CPU per run (interrupt handler), 4 MB of memory, 256 KB of stack, 2000 characters of source, 12 requests.
 */
export type Effect =
  | { t: 'say'; text: string }
  | { t: 'give'; item: string; n: number }
  | { t: 'mood'; need: string; delta: number }
  | { t: 'note'; text: string }
  | { t: 'fetch'; url: string }
  | { t: 'mark'; text: string }
  | { t: 'ask'; who: string; text: string }
  | { t: 'remind'; text: string; hours: number }
  | { t: 'combine'; a: string; b: string };
/** the only things a script may ask the world about (read-only, cheap, no owner data, no visitor text, no files, no network): weather now, season and day length, the moon, the time of day, the latest followed headline, how many regions and beacons it has, the nearest neighbor */
export const SENSES = ['weather', 'season', 'daylength', 'moon', 'timeofday', 'headline', 'regions', 'beacons', 'neighbor'] as const;
export interface Facts { senses?: Record<string, string | number>; tick: number; day: number; energy: number; hour: number; weather: string; inv: Record<string, number>; seed: number; web?: Record<string, string>; near?: string[]; kept?: string[] }
export interface RunResult { senses?: string[]; ok: boolean; effects: Effect[]; error?: string; ms: number; timedOut?: boolean }

export const LIMITS = { ms: 50, memory: 2 * 1024 * 1024, stack: 256 * 1024, source: 2000, effects: 12, text: 140, senses: 6 };

/**
 * A first, cheap screen on the source text. The engine itself is the real wall (no host access exists inside it), but a few built-ins do their
 * work in native code where the CPU deadline cannot interrupt them (huge array fills and copies can hold a thread for seconds). Scripts are meant
 * to be tiny, so they do not get those built-ins, nor ways to reach them by building a name out of pieces.
 */
const DENY = /\b(constructor|prototype|__proto__|Function|eval|Reflect|Proxy|import|export|globalThis|self|window|Array|ArrayBuffer|Uint8Array|Float64Array|SharedArrayBuffer|Atomics|WebAssembly|fill|repeat|slice|splice|concat|padStart|padEnd|fromCharCode|join|flat|flatMap|copyWithin|sort|reverse)\b|\[\s*['"`]|\[[^\]]*\+|\bthis\b/;
export function precheck(source: string): string | null {
  if (typeof source !== 'string' || source.length < 5 || source.length > LIMITS.source) return 'script is empty or too long';
  const m = DENY.exec(source); return m ? `not allowed in a small script: ${m[0].trim().slice(0, 20)}` : null;
}

let mod: Promise<QuickJSWASMModule> | null = null;
export const loadSandbox = () => (mod ??= newQuickJSWASMModuleFromVariant(variant as any));

/**
 * The hard wall against a frozen server: in the released app every script runs in its own worker thread (release/sandbox-worker.mjs) that the
 * main thread terminates on a wall-clock watchdog, so even a native built-in that ignores the CPU deadline can only freeze the worker, never
 * the app. Without that file (tests, dev) the script runs in-process under the screen and the engine limits.
 */
const WATCHDOG_MS = 1500;
export function workerFile(): string | null {
  const env = process.env.RESIDENT_SANDBOX_WORKER; if (env) return fs.existsSync(env) ? env : null;
  try { const f = fileURLToPath(new URL('./sandbox-worker.mjs', import.meta.url)); return fs.existsSync(f) ? f : null; } catch { return null; }
}
export function runInWorker(file: string, source: string, facts: Facts): Promise<RunResult> {
  const t0 = Date.now();
  return new Promise<RunResult>((resolve) => {
    let done = false; let w: Worker | null = null;
    const finish = (r: RunResult) => { if (done) return; done = true; clearTimeout(timer); try { void w?.terminate(); } catch { /* already gone */ } resolve(r); };
    const timer = setTimeout(() => finish({ ok: false, effects: [], error: 'it ran for far too long and was stopped', ms: Date.now() - t0, timedOut: true }), WATCHDOG_MS);
    try {
      w = new Worker(file, { workerData: { source, facts }, resourceLimits: { maxOldGenerationSizeMb: 96, maxYoungGenerationSizeMb: 16, stackSizeMb: 2 }, env: {}, stdout: false, stderr: false });
      w.once('message', (m: RunResult) => finish(m && typeof m === 'object' && Array.isArray(m.effects) ? { ...m, effects: m.effects.slice(0, LIMITS.effects) } : { ok: false, effects: [], error: 'no answer', ms: Date.now() - t0 }));
      w.once('error', (e) => finish({ ok: false, effects: [], error: String((e as any)?.message ?? e).slice(0, 160), ms: Date.now() - t0 }));
      w.once('exit', () => finish({ ok: false, effects: [], error: 'it stopped without an answer', ms: Date.now() - t0 }));
    } catch (e: any) { finish({ ok: false, effects: [], error: String(e?.message ?? e).slice(0, 160), ms: Date.now() - t0 }); }
  });
}

export async function runScript(source: string, facts: Facts): Promise<RunResult> {
  const bad = precheck(source); if (bad) return { ok: false, effects: [], error: bad, ms: 0 };
  const file = workerFile();
  return file ? runInWorker(file, source, facts) : runInProcess(source, facts);
}

/** The engine itself (what the worker runs; also the fallback when there is no worker file). Assumes the source already passed `precheck`. */
export async function runInProcess(source: string, facts: Facts): Promise<RunResult> {
  const t0 = Date.now();
  const QJS = await loadSandbox();
  const rt = QJS.newRuntime();
  rt.setMemoryLimit(LIMITS.memory); rt.setMaxStackSize(LIMITS.stack);
  const deadline = Date.now() + LIMITS.ms; let timedOut = false;
  rt.setInterruptHandler(() => { if (Date.now() > deadline) { timedOut = true; return true; } return false; });
  const ctx: QuickJSContext = rt.newContext();
  const effects: Effect[] = [], sensed: string[] = [];
  const str = (h: any) => { try { return String(ctx.dump(h) ?? ''); } catch { return ''; } };
  const num = (h: any) => { const v = Number(ctx.dump(h)); return Number.isFinite(v) ? v : 0; };
  const push = (e: Effect) => { if (effects.length < LIMITS.effects) effects.push(e); };
  try {
    const world = ctx.newObject();
    const fn = (name: string, f: (...a: any[]) => any) => { const h = ctx.newFunction(name, (...a) => { const r = f(...a); return r === undefined ? ctx.undefined : r === null ? ctx.null : typeof r === 'number' ? ctx.newNumber(r) : ctx.newString(String(r)); }); ctx.setProp(world, name, h); h.dispose(); };
    fn('say', (t) => { push({ t: 'say', text: str(t).slice(0, LIMITS.text) }); });
    fn('give', (i, n) => { push({ t: 'give', item: str(i).slice(0, 24), n: Math.round(num(n)) || 1 }); });
    fn('mood', (k, d) => { push({ t: 'mood', need: str(k).slice(0, 16), delta: num(d) }); });
    fn('note', (t) => { push({ t: 'note', text: str(t).slice(0, LIMITS.text) }); });
    // small requests about its own world; the host validates and caps each one (a mark on its map, a question for someone near, a note to its later self, two kept things made into a third)
    fn('mark', (t) => { push({ t: 'mark', text: str(t).slice(0, 60) }); });
    fn('ask', (w, t) => { push({ t: 'ask', who: str(w).slice(0, 24), text: str(t).slice(0, 80) }); });
    fn('remind', (t, h) => { push({ t: 'remind', text: str(t).slice(0, 100), hours: Math.max(1, Math.min(48, Math.round(num(h)) || 6)) }); });
    fn('combine', (a, b) => { push({ t: 'combine', a: str(a).slice(0, 40), b: str(b).slice(0, 40) }); });
    // sense(name): a read-only look at a fixed short list of facts the host prepared before the run; an unknown name or too many questions stops the script
    fn('sense', (n) => { const k = str(n).toLowerCase().trim().slice(0, 16); if (!(SENSES as readonly string[]).includes(k)) throw new Error(`unknown sense: ${k.replace(/[^a-z]/g, '').slice(0, 12)}`); if (sensed.length >= LIMITS.senses) throw new Error('asked the world too many questions'); sensed.push(k); const v = facts.senses?.[k]; return v === undefined ? '' : typeof v === 'number' ? v : String(v).slice(0, 120); });
    // a connection of sorts: world.get(url) returns the text of a page the host already fetched, or null and asks the host to fetch it for next time
    fn('get', (u) => { const url = str(u).slice(0, 300); const hit = facts.web?.[url]; if (hit === undefined) { push({ t: 'fetch', url }); return null as any; } return hit; });
    // read-only facts as plain data, and a deterministic random number (so a dry run and a real run agree)
    let s = facts.seed >>> 0 || 1; fn('rand', () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; });
    const data = ctx.evalCode(`(${JSON.stringify({ tick: facts.tick, day: facts.day, energy: Math.round(facts.energy), hour: facts.hour, weather: facts.weather, inv: facts.inv, near: (facts.near ?? []).slice(0, 6), kept: (facts.kept ?? []).slice(0, 10) })})`);
    if (data.error) { data.error.dispose(); } else { for (const k of ['tick', 'day', 'energy', 'hour', 'weather', 'inv', 'near', 'kept']) { const v = ctx.getProp(data.value, k); ctx.setProp(world, k, v); v.dispose(); } data.value.dispose(); }
    ctx.setProp(ctx.global, 'world', world); world.dispose();
    const res = ctx.evalCode(`"use strict";\n${source}\n;(typeof run === 'function') ? run(world) : (function(){ throw new Error('no run function'); })();`, 'invention.js');
    if (res.error) { const err = ctx.dump(res.error); res.error.dispose(); return { ok: false, effects: [], senses: sensed, error: String(err?.message ?? err).slice(0, 160), ms: Date.now() - t0, timedOut }; }
    res.value.dispose();
    return { ok: true, effects, senses: sensed, ms: Date.now() - t0 };
  } catch (e: any) {
    return { ok: false, effects: [], senses: sensed, error: String(e?.message ?? e).slice(0, 160), ms: Date.now() - t0, timedOut };
  } finally { try { ctx.dispose(); } catch { /* ignore */ } try { rt.dispose(); } catch { /* ignore */ } }
}
