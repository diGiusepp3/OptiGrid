import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_TECHNICIAN_CALENDAR_COLOR,
  isTechnicianCalendarColor,
  technicianCalendarColorAt,
  TECHNICIAN_CALENDAR_COLOR_PALETTE,
} from './technician-color.ts';

test('technician calendar colors accept only #RRGGBB hex values', () => {
  assert.equal(isTechnicianCalendarColor('#22C55E'), true);
  assert.equal(isTechnicianCalendarColor('#aBcD09'), true);
  assert.equal(isTechnicianCalendarColor('22C55E'), false);
  assert.equal(isTechnicianCalendarColor('#22C55'), false);
  assert.equal(isTechnicianCalendarColor('#22C55EE'), false);
  assert.equal(isTechnicianCalendarColor('#GG0000'), false);
  assert.equal(isTechnicianCalendarColor(null), false);
});

test('migration palette order is stable and wraps after its 12 distinct colors', () => {
  assert.deepEqual(TECHNICIAN_CALENDAR_COLOR_PALETTE, [
    '#22C55E', '#3B82F6', '#F59E0B', '#A855F7', '#EF4444', '#06B6D4',
    '#F97316', '#14B8A6', '#EC4899', '#84CC16', '#6366F1', '#64748B',
  ]);
  assert.equal(new Set(TECHNICIAN_CALENDAR_COLOR_PALETTE).size, 12);
  assert.equal(DEFAULT_TECHNICIAN_CALENDAR_COLOR, '#22C55E');
  assert.equal(technicianCalendarColorAt(0), '#22C55E');
  assert.equal(technicianCalendarColorAt(11), '#64748B');
  assert.equal(technicianCalendarColorAt(12), '#22C55E');
});
