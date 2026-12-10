import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net';
// Node tries the next address after only 250 ms by default; from a far-away host (e.g. to ntfy.sh) that made every attempt time out. Give each address 3 s.
setDefaultAutoSelectFamilyAttemptTimeout(3000);
// Default mode: one autonomous Resident ("The Resident"). The earlier multi-character Tiny Town is kept as TOWN_MODE=legacy.
if (process.env.TOWN_MODE !== 'legacy') {
  const { startResident } = await import('./resident/main.js');
  await startResident();
} else {
  await import('./legacyTown.js');
}
