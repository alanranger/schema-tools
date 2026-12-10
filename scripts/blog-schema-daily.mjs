#!/usr/bin/env node
/**
 * Daily 07:00 job: new blog slugs only → four schema files → one commit (never overwrite).
 *
 * Windows Task Scheduler: task name "AlanBlogSchemaDaily", trigger 07:00 Europe/London (local PC clock),
 * setting "Run task as soon as possible after a scheduled start is missed". Installed by:
 *   powershell -ExecutionPolicy Bypass -File scripts/install-blog-schema-daily-task.ps1
 * Logs: %LOCALAPPDATA%\AlanBlogSchemaDaily\logs\blog-schema-daily-YYYY-MM-DD.log
 *
 * Skips quietly when BAU / Update-all holds the shared locks or this job is already running.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  SCHEMA_TOOLS_ROOT, DEFAULT_REPO, ORIGIN, acquireJobLock, releaseJobLock, bauOrRunnerBusy,
  fetchBlogFeedItems, planFromFeed, copyMissingOnly, postToolReport,
} from './lib/blog-schema-daily-lib.mjs';
import { assertClean, commitAndPush } from './lib/deploy-schemas.mjs';
import { deployCommitMessage } from './lib/deploy-commit-message.mjs';

const arg = (flag, fallback = '') => {
  const i = process.argv.indexOf(flag);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const has = (flag) => process.argv.includes(flag);
const LOG_DIR = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'AlanBlogSchemaDaily', 'logs');
const REPO = path.resolve(arg('--repo', process.env.BLOG_SCHEMA_REPO || DEFAULT_REPO));
const DRY = has('--dry-run');

function log(msg) {
  fs.mkdirSync(LOG_DIR, { recursive: true });
  const line = `${new Date().toISOString()} ${msg}`;
  if (!has('--quiet')) console.log(line);
  fs.appendFileSync(path.join(LOG_DIR, `blog-schema-daily-${new Date().toISOString().slice(0, 10)}.log`), `${line}\n`);
}

async function fail(reason, summary = {}) {
  log(`FAILED: ${reason}`);
  if (DRY) return 1;
  try {
    await postToolReport({
      state: 'failed',
      items_processed: summary.feedSlugs || 0,
      errors: 1,
      failed: [{ url: `${ORIGIN}/blog-on-photography`, reason }],
      summary,
    });
  } catch (e) { log(`tool_run_reports post failed: ${e.message}`); }
  return 1;
}

async function main() {
  if (!DRY && !acquireJobLock()) {
    log('skip: another blog-schema-daily run holds the lock');
    return 0;
  }
  try {
    if (!DRY && bauOrRunnerBusy()) {
      log('skip: Update-all / BAU lock held');
      try { await postToolReport({ state: 'skipped', items_processed: 0, errors: 0, summary: { reason: 'bau-or-runner-busy' } }); } catch (e) { log(`tool_run_reports: ${e.message}`); }
      return 0;
    }
    const items = await fetchBlogFeedItems();
    const plan = planFromFeed(REPO, items);
    log(`feed ${plan.feedSlugs} slugs; generate ${plan.work.length} (${plan.work.map((w) => w.slug).join(', ') || 'none'})`);
    const reportOk = async (body) => {
      if (DRY) return;
      try { await postToolReport(body); } catch (e) { log(`tool_run_reports: ${e.message}`); }
    };
    if (!plan.work.length) {
      await reportOk({ state: 'ok', items_processed: plan.feedSlugs, errors: 0, summary: { feed_slugs: plan.feedSlugs, generated_slugs: 0, committed_files: 0 } });
      return 0;
    }
    if (DRY) return 0;

    const outDir = path.join(SCHEMA_TOOLS_ROOT, 'outputs', 'blog-schema-daily', String(Date.now()));
    const slugs = plan.work.map((w) => w.slug).join(',');
    const cli = spawnSync(process.execPath, ['scripts/app-cli.mjs', 'blog-posts', '--out', outDir, '--slugs', slugs], {
      cwd: SCHEMA_TOOLS_ROOT, stdio: 'inherit', env: process.env,
    });
    if (cli.status !== 0) return fail(`app-cli blog-posts exited ${cli.status}`, { feedSlugs: plan.feedSlugs, slugs });

    assertClean(REPO);
    const sandboxRepo = path.join(outDir, 'alanranger-schema');
    const copied = copyMissingOnly(sandboxRepo, REPO, plan.work);
    if (!copied.length) {
      await reportOk({ state: 'ok', items_processed: plan.feedSlugs, errors: 0, summary: { feed_slugs: plan.feedSlugs, generated_slugs: 0, committed_files: 0, note: 'nothing new to copy' } });
      return 0;
    }
    const message = deployCommitMessage(copied, []);
    const pub = commitAndPush({ repo: REPO, files: copied, message, expectExact: true, restoreOnAbort: true });
    if (pub.nothing) {
      await reportOk({ state: 'ok', items_processed: plan.feedSlugs, errors: 0, summary: { feed_slugs: plan.feedSlugs, generated_slugs: plan.work.length, committed_files: 0 } });
      return 0;
    }
    log(`commit ${pub.commit} (${pub.files.length} files)`);
    await reportOk({
      state: 'ok',
      items_processed: plan.feedSlugs,
      errors: 0,
      summary: { feed_slugs: plan.feedSlugs, generated_slugs: plan.work.length, committed_files: pub.files.length, commit: pub.commit, files: pub.files },
    });
    return 0;
  } catch (e) {
    return fail(String(e.message || e));
  } finally {
    if (!DRY) releaseJobLock();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((c) => process.exit(c)).catch((e) => { console.error(e); process.exit(1); });
}