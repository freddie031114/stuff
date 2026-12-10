export {};
// Default mode: one autonomous Resident ("The Resident"). The earlier multi-character Tiny Town is kept as TOWN_MODE=legacy.
if (process.env.TOWN_MODE !== 'legacy') {
  const { startResident } = await import('./resident/main.js');
  await startResident();
} else {
  await import('./legacyTown.js');
}
