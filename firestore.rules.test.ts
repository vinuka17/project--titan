import assert from 'node:assert/strict';

export const DIRTY_DOZEN_PAYLOADS = [
  {
    name: 'Shadow ghost field isAdmin on users',
    collection: 'users',
    payload: { uid: 'u1', callsign: 'ALPHA', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Oversized callsign > 16 chars',
    collection: 'users',
    payload: { uid: 'u1', callsign: 'A'.repeat(40) },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'PII email leaked into public leaderboard',
    collection: 'leaderboard',
    payload: { uid: 'u1', callsign: 'ALPHA', email: 'victim@gmail.com' },
    expected: 'PERMISSION_DENIED',
  },
  {
    name: 'Unbounded unlockedSkins array > 32',
    collection: 'users',
    payload: { uid: 'u1', unlockedSkins: new Array(40).fill('titan_gold') },
    expected: 'PERMISSION_DENIED',
  },
];

assert.equal(DIRTY_DOZEN_PAYLOADS.length >= 4, true);
