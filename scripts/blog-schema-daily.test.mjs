import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import {
  slugFromFeedItem, missingBlogFiles, planFromFeed, copyMissingOnly, BLOG_POST_SUFFIXES,
} from './lib/blog-schema-daily-lib.mjs';

test('slugFromFeedItem prefers urlId', () => {
  assert.equal(slugFromFeedItem({ urlId: 'Honest-Judgement' }), 'honest-judgement');
});

test('missingBlogFiles lists only absent four-file types', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-daily-'));
  const slug = 'demo-slug';
  fs.writeFileSync(path.join(dir, `${slug}_schema.json`), '{}');
  const missing = missingBlogFiles(dir, slug);
  assert.equal(missing.length, BLOG_POST_SUFFIXES.length - 1);
  assert.ok(missing.every((f) => f.startsWith(slug)));
});

test('planFromFeed returns work only for partial / empty slugs', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-plan-'));
  fs.writeFileSync(path.join(dir, 'have-all_schema.json'), '{}');
  for (const sfx of BLOG_POST_SUFFIXES.slice(1)) fs.writeFileSync(path.join(dir, `have-all${sfx}`), '{}');
  const items = [{ urlId: 'have-all' }, { urlId: 'need-one' }];
  const plan = planFromFeed(dir, items);
  assert.equal(plan.feedSlugs, 2);
  assert.deepEqual(plan.work.map((w) => w.slug), ['need-one']);
  assert.equal(plan.work[0].missing.length, 4);
});

test('copyMissingOnly never overwrites existing repo files', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-copy-'));
  const live = path.join(root, 'live');
  const sand = path.join(root, 'sand');
  fs.mkdirSync(live, { recursive: true });
  fs.mkdirSync(sand, { recursive: true });
  const slug = 'x';
  const file = `${slug}_schema.json`;
  fs.writeFileSync(path.join(live, file), '{"live":true}');
  fs.writeFileSync(path.join(sand, file), '{"sand":true}');
  fs.writeFileSync(path.join(sand, `${slug}_blogposting.json`), '{}');
  const copied = copyMissingOnly(sand, live, [{ slug, missing: [file, `${slug}_blogposting.json`] }]);
  assert.deepEqual(copied, [`${slug}_blogposting.json`]);
  assert.equal(fs.readFileSync(path.join(live, file), 'utf8'), '{"live":true}');
});