#!/usr/bin/env node
// node scripts/test-openai-reminder.mjs  (Node 23+ runs the .ts import directly)
import assert from 'node:assert/strict';
import { isAlertDue } from '../src/lib/openai-reminder.ts';

// IST = UTC+5:30, so 18:00 IST = 12:30 UTC, 10:00 IST = 04:30 UTC.
const at = (iso) => new Date(iso);

// Never told: due at any hour.
assert.equal(isAlertDue(null, at('2026-12-05T04:30:00Z')), true);

// Told 18:00 yesterday, now 18:00 today: reminder.
assert.equal(isAlertDue('2026-12-04T12:30:00Z', at('2026-12-05T12:30:05Z')), true);
// Told 18:00 yesterday, now 10:00 / 13:00 / 22:00 today: silent.
assert.equal(isAlertDue('2026-12-04T12:30:00Z', at('2026-12-05T04:30:00Z')), false);
assert.equal(isAlertDue('2026-12-04T12:30:00Z', at('2026-12-05T07:30:00Z')), false);
assert.equal(isAlertDue('2026-12-04T12:30:00Z', at('2026-12-05T16:30:00Z')), false);
// Told 10:00 today, now 18:00 today: waits for tomorrow's 18:00.
assert.equal(isAlertDue('2026-12-05T04:30:00Z', at('2026-12-05T12:30:00Z')), false);
assert.equal(isAlertDue('2026-12-05T04:30:00Z', at('2026-12-06T12:30:00Z')), true);
// Told 22:00 yesterday IST (16:30 UTC), now 18:00 today: next IST day, reminder.
assert.equal(isAlertDue('2026-12-04T16:30:00Z', at('2026-12-05T12:30:00Z')), true);
// Told 18:00 today (re-stamped), a manual check later in the 18:xx hour: silent.
assert.equal(isAlertDue('2026-12-05T12:30:00Z', at('2026-12-05T13:10:00Z')), false);

console.log('openai-reminder: all ok');
