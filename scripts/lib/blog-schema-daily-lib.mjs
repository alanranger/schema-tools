/**
 * Daily blog post schema: discover new slugs from the live feed, generate only missing four-file sets.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE_UA } from './site-identity.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SCHEMA_TOOLS_ROOT = path.resolve(HERE, '../..');
export const WEB = path.resolve(SCHEMA_TOOLS_ROOT, '..');
export const DEFAULT_REPO = path.join(SCHEMA_TOOLS_ROOT, 'alanranger-schema');
export const BLOG_POST_SUFFIXES = ['_schema.json', '_blogposting.json', '_breadcrumb.json', '_image.json'];
export const ORIGIN = 'https://www.alanranger.com';
export const TOOL_REPORT_URL = 'https://ai-geo-audit.vercel.app/api/aigeo/tool-run-report';
export const TOOL_NAME = 'blog-schema-daily';
export const VERSION = '2026-12-10';
const STALE_MS = 6 * 60 * 60 * 1000;
const RUNNER_LOCK = path.join(os.tmpdir(), 'alan-update-all-runner.lock');
const JOB_LOCK = path.join(os.tmpdir(), 'alan-blog-schema-daily.lock');
const AUTO_SYNC_LOCK = path.join(WEB, 'alan-shared-resources', 'csv', '.update-all.lock');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function slugFromFeedItem(item) {
  const urlId = String(item?.urlId || item?.urlSlug || '').trim();
  if (urlId) return urlId.toLowerCase();
  const u = String(item?.fullUrl || item?.url || '').trim();
  const m = u.match(/\/blog-on-photography\/([^/?#]+)/i);
  return m ? m[1].toLowerCase() : '';
}

function lockHeld(file) {
  if (!fs.existsSync(file)) return false;
  try {
    const held = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Date.now() - Date.parse(held.at || 0) > STALE_MS) return false;
    if (held.pid) {
      try { process.kill(held.pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
    }
    return true;
  } catch { return false; }
}

export function bauOrRunnerBusy() {
  return lockHeld(RUNNER_LOCK) || lockHeld(AUTO_SYNC_LOCK);
}

export function acquireJobLock() {
  if (lockHeld(JOB_LOCK)) return false;
  fs.writeFileSync(JOB_LOCK, JSON.stringify({ pid: process.pid, at: new Date().toISOString(), host: os.hostname() }));
  return true;
}

export function releaseJobLock() {
  try {
    const held = JSON.parse(fs.readFileSync(JOB_LOCK, 'utf8'));
    if (held.pid === process.pid) fs.unlinkSync(JOB_LOCK);
  } catch { /* gone */ }
}

export function missingBlogFiles(repo, slug) {
  return BLOG_POST_SUFFIXES.map((sfx) => `${slug}${sfx}`).filter((name) => !fs.existsSync(path.join(repo, name)));
}

export function planFromFeed(repo, items) {
  const slugs = [...new Set(items.map(slugFromFeedItem).filter(Boolean))];
  const work = slugs.map((slug) => ({ slug, missing: missingBlogFiles(repo, slug) })).filter((w) => w.missing.length);
  return { feedSlugs: slugs.length, work };
}

export async function fetchBlogFeedItems(fetchFn = fetch, gapMs = 6000) {
  const items = [];
  let url = `${ORIGIN}/blog-on-photography?format=json`;
  while (url) {
    const res = await fetchFn(url, { headers: { 'User-Agent': SITE_UA }, cache: 'no-store' });
    if (!res.ok) throw new Error(`feed HTTP ${res.status} for ${url}`);
    const j = await res.json();
    items.push(...(j.items || []));
    const next = j.pagination?.nextPageUrl;
    url = next ? `${ORIGIN}${next}${String(next).includes('?') ? '&' : '?'}format=json` : null;
    if (url) await sleep(gapMs);
  }
  return items;
}

export function copyMissingOnly(sandboxRepo, liveRepo, work) {
  const copied = [];
  for (const row of work) {
    for (const file of row.missing) {
      const dest = path.join(liveRepo, file);
      if (fs.existsSync(dest)) continue;
      const src = path.join(sandboxRepo, file);
      if (!fs.existsSync(src)) throw new Error(`generator did not write ${file}`);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(src, dest);
      copied.push(file);
    }
  }
  return [...new Set(copied)];
}

export async function postToolReport(payload) {
  const body = {
    tool: TOOL_NAME,
    flow: 'daily',
    run_id: `blog-schema-${Date.now()}`,
    started_at: new Date().toISOString(),
    version: VERSION,
    ...payload,
  };
  const res = await fetch(TOOL_REPORT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`tool_run_reports ${res.status}: ${JSON.stringify(json).slice(0, 200)}`);
  return json;
}