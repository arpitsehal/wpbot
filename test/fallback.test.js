import test from 'node:test';
import assert from 'node:assert/strict';
import { fallbackClassify } from '../src/ai.js';

test('keyword fallback sorts common messages', () => {
  assert.equal(fallbackClassify({ text: 'Good morning, check in' }).category, 'attendance');
  assert.equal(fallbackClassify({ text: 'checking out now' }).attendance.event, 'check_out');
  assert.equal(fallbackClassify({ text: 'on sick leave today' }).attendance.event, 'leave');
  assert.equal(fallbackClassify({ caption: 'paid electricity bill' }).category, 'invoice');
  assert.equal(fallbackClassify({ filename: 'offer_letter.pdf' }).category, 'document');
  assert.equal(fallbackClassify({ text: 'hello' }).category, 'other');
});
