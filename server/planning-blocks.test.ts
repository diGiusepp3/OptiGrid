import test from 'node:test';
import assert from 'node:assert/strict';
import { effectiveBlockMinutes, resolvePlanningBlocks, uniqueTechnicianHours } from './planning-blocks.ts';

test('half-day installations reserve complete VM and NM blocks, not leftover time', () => {
  assert.deepEqual(resolvePlanningBlocks({ durationMinutes: 180 }), [
    { kind: 'VM', startMinute: 480, endMinute: 720 },
    { kind: 'NM', startMinute: 750, endMinute: 990 },
  ]);
});

test('long installation occupies the full day and rejects duration beyond the configured day', () => {
  assert.deepEqual(resolvePlanningBlocks({ durationMinutes: 300 }), [{ kind: 'DAG', startMinute: 480, endMinute: 990 }]);
  assert.deepEqual(resolvePlanningBlocks({ durationMinutes: 600 }), []);
});

test('VM and NM times are configurable and FLEX remains duration-based', () => {
  assert.deepEqual(resolvePlanningBlocks({ durationMinutes: 180, morningStart: 510, morningEnd: 750, afternoonStart: 810, afternoonEnd: 1050 }), [
    { kind: 'VM', startMinute: 510, endMinute: 750 },
    { kind: 'NM', startMinute: 810, endMinute: 1050 },
  ]);
  assert.deepEqual(resolvePlanningBlocks({ durationMinutes: 90, flex: true })[0], { kind: 'FLEX', startMinute: 480, endMinute: 570 });
});

test('individual technician hours count unique crew members only', () => {
  assert.equal(uniqueTechnicianHours(['a', 'b', 'a'], 8), 16);
});

test('a full effective workday excludes lunch from installation capacity but reserves both calendar blocks', () => {
  const [day] = resolvePlanningBlocks({ durationMinutes: 480 });
  assert.deepEqual(day, { kind: 'DAG', startMinute: 480, endMinute: 990 });
  assert.equal(day.endMinute - day.startMinute, 510, 'calendar reservation includes the 30-minute lunch gap');
  assert.equal(effectiveBlockMinutes(day), 480, 'effective installation time excludes the lunch gap');
  assert.deepEqual(resolvePlanningBlocks({ durationMinutes: 481 }), [], 'more than 8 effective hours cannot fit in this day');
});
