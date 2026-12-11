// Entry point of the sandbox worker thread (bundled to release/sandbox-worker.mjs). It only ever runs one script and answers once.
import { parentPort, workerData } from 'node:worker_threads';
import { runInProcess, precheck, type Facts } from './sandbox.js';

const { source, facts } = workerData as { source: string; facts: Facts };
const bad = precheck(String(source ?? ''));
const done = bad ? Promise.resolve({ ok: false, effects: [], error: bad, ms: 0 }) : runInProcess(String(source), facts);
void done.then((r) => parentPort?.postMessage(r));
