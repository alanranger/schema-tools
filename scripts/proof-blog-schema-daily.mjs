#!/usr/bin/env node
/**
 * Sandbox proof for blog-schema-daily (no live CDN / real remote touched).
 *   node scripts/proof-blog-schema-daily.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SLUG = 'honest-photography-judgement';
const SUFFIX = '_image.json';
const { git } = await import('./lib/deploy-schemas.mjs');

function must(r, label) {
  if (r.code !== 0) throw new Error(`${label}: ${r.stderr || r.stdout}`);
  return (r.stdout || '').trim();
}

function throwaway() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'proof-blog-daily-'));
  const remote = path.join(base, 'remote.git');
  const work = path.join(base, 'work');
  const liveRepo = 'G:/Dropbox/alan ranger photography/Website Code/Schema Tools/alanranger-schema';
  must(git(base, ['clone', '-q', '--bare', liveRepo, remote]), 'bare');
  must(git(base, ['clone', '-q', '-c', 'core.autocrlf=false', remote, work]), 'work');
  for (const [k, v] of [['user.email', 'proof@example.invalid'], ['user.name', 'blog-schema-daily proof'], ['core.autocrlf', 'false']]) {
    must(git(work, ['config', k, v]), 'config');
  }
  return { base, remote, work };
}

function runDaily(repo, extra = []) {
  const r = spawnSync(process.execPath, ['scripts/blog-schema-daily.mjs', '--repo', repo, ...extra], {
    cwd: ROOT, encoding: 'utf8', env: { ...process.env, BLOG_SCHEMA_REPO: repo },
  });
  return r;
}

const t = throwaway();
const target = path.join(t.work, `${SLUG}${SUFFIX}`);
assert.ok(fs.existsSync(target), 'fixture file missing in clone');
must(git(t.work, ['rm', '-q', target]), 'git rm');
must(git(t.work, ['commit', '-q', '-m', 'proof: remove one blog file']), 'commit gap');

const gen = runDaily(t.work);
assert.equal(gen.status, 0, gen.stdout + gen.stderr);
const commitsAfter = must(git(t.work, ['rev-list', '--count', 'HEAD']), 'count');
assert.ok(fs.existsSync(target), 'missing file restored');
const lastMsg = must(git(t.work, ['log', '-1', '--format=%s']), 'log');
assert.ok(lastMsg.includes('schema'), lastMsg);

const again = runDaily(t.work);
assert.equal(again.status, 0);
const commitsAgain = must(git(t.work, ['rev-list', '--count', 'HEAD']), 'count2');
assert.equal(commitsAfter, commitsAgain, 'second run must not commit');

console.log('proof-blog-schema-daily: OK');