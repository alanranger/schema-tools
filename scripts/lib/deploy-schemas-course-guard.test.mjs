import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { assertCourseLandingMonthlyOffer } from './deploy-schemas.mjs';

const FILE = 'free-online-photography-course_landing_schema.json';

function writeDoc(offers) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'course-guard-'));
  fs.writeFileSync(path.join(dir, FILE), JSON.stringify({ '@graph': [{ '@type': 'Course', offers }] }));
  return dir;
}

test('skips when course landing is not in the publish list', () => {
  assert.doesNotThrow(() => assertCourseLandingMonthlyOffer('/nope', ['other.json']));
});

test('refuses two-offer annual-only Course', () => {
  const dir = writeDoc([{ name: '14-day free trial' }, { name: 'Annual membership' }]);
  assert.throws(() => assertCourseLandingMonthlyOffer(dir, [FILE]), /Monthly membership/);
});

test('allows three offers including Monthly', () => {
  const dir = writeDoc([
    { name: '14-day free trial' },
    { name: 'Monthly membership' },
    { name: 'Annual membership' }
  ]);
  assert.doesNotThrow(() => assertCourseLandingMonthlyOffer(dir, [FILE]));
});
