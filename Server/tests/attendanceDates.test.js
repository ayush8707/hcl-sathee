const assert = require("assert");
const { classDateProblem, checkInTimeFor, indiaDate } = require("../src/Utils/attendanceDates");

// Mon 30 Nov 2026, 10:00 in India.
const now = new Date("2026-11-30T04:30:00Z");
assert.strictEqual(indiaDate(now), "2026-11-30");

// Class attendance: today and the 2 days before.
assert.strictEqual(classDateProblem("2026-11-30", now), null);
assert.strictEqual(classDateProblem("2026-11-29", now), null);
assert.strictEqual(classDateProblem("2026-11-28", now), null);
assert.match(classDateProblem("2026-11-27", now), /last 2 days/);
assert.match(classDateProblem("2026-12-01", now), /future/);
assert.match(classDateProblem("30-11-2026", now), /valid/);

// Check-in sent online: server time, today only.
assert.deepStrictEqual(checkInTimeFor({ date: "2026-11-30", now }), { time: now });
assert.match(checkInTimeFor({ date: "2026-11-29", now }).error, /only works for today/);

// Sent straight away from the phone: no "sent later".
const r1 = checkInTimeFor({ date: "2026-11-30", capturedAt: "2026-11-30T04:29:30Z", now });
assert.strictEqual(r1.time.toISOString(), "2026-11-30T04:29:30.000Z");
assert.strictEqual(r1.sentAt, undefined);

// Taken offline at 9:05 India time, sent at 10:00: keeps 9:05, notes sent later.
const r2 = checkInTimeFor({ date: "2026-11-30", capturedAt: "2026-11-30T03:35:00Z", now });
assert.strictEqual(r2.time.toISOString(), "2026-11-30T03:35:00.000Z");
assert.strictEqual(r2.sentAt, now);

// Yesterday's departure, saved offline, sent this morning: allowed (within 24 h).
const r3 = checkInTimeFor({ date: "2026-11-29", capturedAt: "2026-11-29T11:30:00Z", now });
assert.strictEqual(r3.time.toISOString(), "2026-11-29T11:30:00.000Z");
assert.ok(r3.sentAt);

// Too old, wrong date, clock far ahead.
assert.match(checkInTimeFor({ date: "2026-11-28", capturedAt: "2026-11-28T04:00:00Z", now }).error, /more than 24 hours/);
assert.match(checkInTimeFor({ date: "2026-11-29", capturedAt: "2026-11-30T03:35:00Z", now }).error, /doesn't match/);
assert.match(checkInTimeFor({ date: "2026-11-30", capturedAt: "2026-11-30T05:00:00Z", now }).error, /clock is ahead/);
// A couple of minutes ahead is fine (clocks drift); recorded as now.
assert.strictEqual(checkInTimeFor({ date: "2026-11-30", capturedAt: "2026-11-30T04:32:00Z", now }).time, now);

console.log("attendance date rule tests passed");
