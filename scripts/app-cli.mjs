#!/usr/bin/env node
/**
 * Command-line runs of the Schema Tools app's own generators (no rewrite): loads index.html in headless Chrome
 * with web security off (as the Electron window runs) and a stand-in window.electronAPI that writes every file
 * the app would write — including "deploys" — into --out instead of the real schema repo / shared outputs.
 *
 *   node scripts/app-cli.mjs event-posts --out <dir> --csv <csv dir> --mappings <05-event-product-mappings-latest.csv>
 *   node scripts/app-cli.mjs blog-index  --out <dir> --csv <csv dir>
 *   node scripts/app-cli.mjs landings    --out <dir> [--paths /home,/about-alan-ranger] [--products <dir>] [--reviews <03 csv>]
 *
 * Output: <out>/alanranger-schema/... and <out>/alan-shared-resources/... (mirrors of the real paths), plus
 * <out>/app-cli-report.json. Requests to alanranger.com made through the API stand-in are paced.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { SITE_UA } from './lib/site-identity.mjs';

/** Squarespace responses can exceed Node's 16 KB header cap and kill the whole generator. */
const HEADER_FLAG = '--max-http-header-size=262144';
if (!process.execArgv.includes(HEADER_FLAG)) {
  const child = spawnSync(process.execPath, [HEADER_FLAG, ...process.argv.slice(1)], { stdio: 'inherit' });
  process.exit(child.status == null ? 1 : child.status);
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const WEB = path.resolve(ROOT, '..');
const REPO = path.join(ROOT, 'alanranger-schema');
const arg = (flag, fallback = '') => { const i = process.argv.indexOf(flag); return i > 0 ? process.argv[i + 1] : fallback; };
const COMMAND = process.argv[2];
const OUT = path.resolve(arg('--out') || path.join(ROOT, 'outputs', 'app-cli'));
const CSV = path.resolve(arg('--csv') || path.join(WEB, 'alan-shared-resources', 'csv'));
const GAP_MS = Number(process.env.ALAN_SITE_GAP_SECONDS || 1.5) * 1000;
/** The desktop app's saved tab options, so command-line runs use the same settings as Alan's app. */
const APP_SETTINGS = JSON.parse(fs.readFileSync(path.join(HERE, 'app-settings.json'), 'utf8')).localStorage;
const writes = [];
let lastSiteRequest = 0;

/** Real path → mirror inside OUT (only paths under Website Code are allowed). */
function mirror(realPath) {
  const rel = path.relative(WEB, path.resolve(realPath));
  if (rel.startsWith('..')) throw new Error(`refusing to write outside Website Code: ${realPath}`);
  return path.join(OUT, rel.replace(/^Schema Tools[\\/]/, ''));
}
const repoMirror = (fileName) => path.join(OUT, 'alanranger-schema', fileName);
const readFirst = (...files) => { const f = files.find((x) => fs.existsSync(x)); return f ? fs.readFileSync(f, 'utf8') : null; };

function writeOut(target, content) {
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, 'utf8');
  writes.push(path.relative(OUT, target));
}

async function pacedFetch(url, opts) {
  if (/alanranger\.com/.test(url)) {
    const wait = GAP_MS - (Date.now() - lastSiteRequest);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    lastSiteRequest = Date.now();
  }
  return fetch(url, opts);
}

/** The electronAPI methods the generators use; deploy-type calls only write into OUT. */
const API = {
  getAppBuildMetadata: () => ({ app: 'SchemaTools', mode: 'app-cli' }),
  // Reads may come from a run's sandbox outside Website Code (--products / --reviews); only writes are confined.
  readFile: (p) => { const m = (() => { try { return mirror(p); } catch { return null; } })(); const c = readFirst(...[m, p].filter(Boolean)); if (c == null) throw new Error(`File not found: ${p}`); return { success: true, content: c }; },
  writeFile: (p, content) => { writeOut(mirror(p), content); return { success: true }; },
  readSchemaFile: (name) => { const c = readFirst(repoMirror(name), path.join(REPO, name)); if (c == null) throw new Error(`Schema file not found: ${name}`); return c; },
  checkFileExists: (name) => fs.existsSync(repoMirror(name)) || fs.existsSync(path.join(REPO, name)),
  listLandingSchemaFiles: () => {
    const names = new Set();
    const addFrom = (dir) => {
      if (!fs.existsSync(dir)) return;
      for (const f of fs.readdirSync(dir)) {
        if (f.endsWith('_landing_schema.json')) names.add(f);
      }
    };
    addFrom(path.join(OUT, 'alanranger-schema'));
    addFrom(REPO);
    addFrom(path.join(OUT, 'alan-shared-resources', 'outputs', 'schema', 'landings'));
    return [...names].sort();
  },
  saveAndDeploySchema: (name, json) => { writeOut(repoMirror(name), json); return { success: true, message: 'app-cli: written to --out (no git)', filePath: repoMirror(name) }; },
  saveSchemaToOutputs: (name, json) => { writeOut(path.join(OUT, 'alan-shared-resources', 'outputs', 'schema', name), json); return { success: true }; },
  batchDeploySchemas: async (files, options = {}) => {
    files.forEach((f) => writeOut(repoMirror(f.fileName), f.jsonContent));
    let deletedCount = 0;
    if (options?.cleanupEventSchemas) {
      const { removeStaleEventSchemaFiles } = await import('./lib/stale-schema-cleanup.mjs');
      // Seed the OUT repo with live event files first so cleanup can see renamed leftovers.
      const outRepo = path.join(OUT, 'alanranger-schema');
      fs.mkdirSync(outRepo, { recursive: true });
      for (const name of fs.readdirSync(REPO)) {
        if (!name.endsWith('_event_schema.json') && !name.endsWith('_event_faq.json')) continue;
        const dest = path.join(outRepo, name);
        if (!fs.existsSync(dest)) fs.copyFileSync(path.join(REPO, name), dest);
      }
      const deleted = removeStaleEventSchemaFiles(outRepo, files.map((f) => f.fileName));
      deletedCount = deleted.length;
      deleted.forEach((name) => deletes.push(name));
    }
    return { success: true, message: `app-cli: ${files.length} files written to --out`, deletedCount };
  },
  httpGetManual: async (url) => { const r = await pacedFetch(url, { method: 'GET', redirect: 'manual' }); return { status: r.status, location: r.headers.get('location') || '' }; },
  /** Stale HowTo/FAQ removal: recorded only when the file exists, and applied only to the copy inside OUT (never the real repo).
   *  The Blog Posts tab asks to delete _faq/_howto for every post without one, whether or not the file exists. */
  deleteSchemaFile: (name) => {
    if (API.checkFileExists(name)) deletes.push(name);
    fs.rmSync(repoMirror(name), { force: true });
    return { success: true };
  }
};
const deletes = [];
const runReports = [];

async function openApp(browser) {
  const page = await browser.newPage();
  page.on('dialog', (d) => { console.log(`[app dialog] ${d.message().slice(0, 200)}`); d.accept().catch(() => {}); });
  page.on('pageerror', (e) => console.error(`[app error] ${String(e.message || e).slice(0, 300)}`));
  await page.exposeFunction('__appCliCall', async (method, args) => {
    if (!API[method]) return { success: false, error: `${method} is not available in app-cli` };
    return API[method](...args);
  });
  await page.addInitScript(({ methods, saved }) => {
    const api = { isElectron: true };
    methods.forEach((m) => { api[m] = (...args) => window.__appCliCall(m, args); });
    window.electronAPI = api;
    Object.entries(saved).forEach(([k, v]) => localStorage.setItem(k, v));
  }, { methods: Object.keys(API), saved: APP_SETTINGS });
  // The app's page fetch tries public CORS proxies first (20 s timeouts each). Answer the first one with a direct,
  // paced fetch in its own response shape, so the same app code runs without third-party hops.
  await page.route('https://api.allorigins.win/get?**', async (route) => {
    const target = new URL(route.request().url()).searchParams.get('url');
    const res = await pacedFetch(target, { headers: { 'User-Agent': SITE_UA } }).catch((e) => {
      throw new Error(`Page fetch failed for ${target}: ${e.cause?.code || e.message}`);
    });
    const contents = res.ok ? await res.text() : '';
    await route.fulfill({ status: res.ok ? 200 : res.status, contentType: 'application/json', body: JSON.stringify({ contents }) });
  });
  // The app's direct page fetches (e.g. Blog Posts' live HTML) go through the same paced fetch.
  await page.route(/^https:\/\/www\.alanranger\.com\//, async (route) => {
    const pageUrl = route.request().url();
    const res = await pacedFetch(pageUrl, { headers: { 'User-Agent': SITE_UA } }).catch((e) => {
      throw new Error(`Page fetch failed for ${pageUrl}: ${e.cause?.code || e.message}`);
    });
    await route.fulfill({ status: res.status, contentType: res.headers.get('content-type') || 'text/html', body: await res.text() });
  });
  // The app's run report to AI GEO Audit is recorded, never sent, from app-cli runs.
  await page.route('https://ai-geo-audit.vercel.app/api/aigeo/tool-run-report', async (route) => {
    runReports.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"app_cli":"not sent"}' });
  });
  // file:// like the Electron window: the generators fall back to https://www.alanranger.com for ids when the
  // page URL is not http(s) (getBaseId), so an http origin here would change the output.
  await page.goto(pathToFileURL(path.join(ROOT, 'index.html')).href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof window.generateEventPostBundle === 'function' && typeof window.generateBlogIndexSchema === 'function', null, { timeout: 60000 });
  return page;
}

/** Changed posts only: never all 324. */
const MAX_BLOG_POSTS = 60;
const BLOG_BASE = 'https://www.alanranger.com/blog-on-photography/';

function blogPostSlugs() {
  const list = arg('--list');
  const fromList = list ? fs.readFileSync(list, 'utf8').split(/\r?\n/).slice(1).map((u) => u.trim().split('/').filter(Boolean).pop()) : [];
  return [...new Set([...(arg('--slugs') || '').split(','), ...fromList].map((s) => (s || '').trim()).filter(Boolean))];
}

/** One post through the Blog Posts tab's own single-URL generator (all 6 file types; stale HowTo/FAQ removed). */
async function blogPostRun(page, slug) {
  const before = writes.length;
  const deletedBefore = deletes.length;
  await page.evaluate(({ url }) => {
    document.getElementById('blogPostsTestUrl').value = url;
    document.getElementById('blogPostsSaveToGithub').checked = true;
  }, { url: `${BLOG_BASE}${slug}` });
  await page.evaluate(() => blogPosts_generateSingleUrl());
  const files = writes.slice(before).map((f) => path.basename(f));
  return { slug, files, removed_stale: deletes.slice(deletedBefore), run_report_recorded: runReports.length > 0 };
}

/** One Event Index tab run (lessons or workshops): the tab's own inputs, generateEventSchema(), exportAndDeploySchema(). */
async function eventIndexRun(page, type, csvFile, processed) {
  await page.setInputFiles('#eventCsvFile', csvFile);
  await page.waitForFunction(() => Array.isArray(events) && events.length > 0, null, { timeout: 30000 });
  await page.setInputFiles('#mappingsCsvFile', arg('--mappings') || path.join(WEB, 'alan-shared-resources', 'csv processed', '05-event-product-mappings-latest.csv'));
  const optional = [['#productsExcelFile', '02 – products_cleaned.xlsx'], ['#reviewsCsvFile', '03 – combined_product_reviews.csv']];
  for (const [sel, name] of optional) if (fs.existsSync(path.join(processed, name))) await page.setInputFiles(sel, path.join(processed, name));
  // Events list their product's published 04 review set (Claude 3 Nov, 11): this run's own 04, not the shared one.
  const p04 = path.join(processed, '04 – alanranger_product_schema_FINAL_WITH_REVIEW_RATINGS.csv');
  if (fs.existsSync(p04)) await page.evaluate((csv) => window.setProduct04Reviews(csv), fs.readFileSync(p04, 'utf8'));
  await page.evaluate(() => generateEventSchema());
  const today = new Date().toISOString().slice(0, 10);
  const got = await page.evaluate((day) => ({ csvType: window.currentEventSchemaCsvType, rows: events.length,
    products: (window.productsData || []).length,
    loadLog: (window.debugLog || []).filter((l) => /products Excel|reviews CSV|XLSX/i.test(String(l))).slice(0, 4),
    past: events.filter((e) => String(e.End_Date || e.Start_Date || '') < day).length,
    eventNodes: ((window.currentEventSchema || {})['@graph'] || []).filter((n) => [].concat(n['@type']).includes('Event')).length }), today);
  if (got.csvType !== type) throw new Error(`event-index ${type}: the tab detected "${got.csvType}"`);
  await page.evaluate(() => exportAndDeploySchema());
  return { type, file: `${type}-schema.json`, csv_rows: got.rows, past_dated_dropped: got.past, events_listed: got.eventNodes,
    other_not_listed: Math.max(0, got.rows - got.past - got.eventNodes), products_loaded: got.products, load_log: got.loadLog };
}

const COMMANDS = {
  'event-posts': async (page) => {
    await page.setInputFiles('#eventPostsLessonsCsvFile', path.join(CSV, '02-beginners-photography-lessons.csv'));
    await page.setInputFiles('#eventPostsWorkshopsCsvFile', path.join(CSV, '03-photographic-workshops-near-me.csv'));
    await page.setInputFiles('#eventPostsMappingsCsvFile', arg('--mappings') || path.join(WEB, 'alan-shared-resources', 'csv processed', '05-event-product-mappings-latest.csv'));
    const ok = await page.evaluate(() => generateEventPostBundle());
    if (!ok) throw new Error(await page.evaluate(() => document.getElementById('eventPostsOutput')?.textContent || 'generate failed'));
    await page.evaluate(() => deployEventPostBundle());
    return page.evaluate(() => document.getElementById('eventPostsOutput')?.textContent || '');
  },
  'blog-index': async (page) => {
    await page.setInputFiles('#blogCsvFile', path.join(CSV, '01-blog-posts.csv'));
    await page.waitForFunction(() => Array.isArray(blogPosts) && blogPosts.length > 0, null, { timeout: 30000 });
    await page.evaluate(() => generateBlogIndexSchema());
    if (!(await page.evaluate(() => !!window.currentBlogSchema))) throw new Error('blog index generate failed');
    await page.evaluate(() => exportAndDeployBlogSchema());
    return page.evaluate(() => (blogDebugLog || []).slice(-6).join('\n'));
  },
  'blog-posts': async (page) => {
    const slugs = blogPostSlugs();
    if (!slugs.length) throw new Error('blog-posts: give --slugs a,b or --list <csv with a url column>');
    if (slugs.length > MAX_BLOG_POSTS) throw new Error(`blog-posts: ${slugs.length} posts requested; the limit is ${MAX_BLOG_POSTS} per run`);
    const results = [];
    for (const slug of slugs) results.push(await blogPostRun(page, slug));
    return JSON.stringify(results);
  },
  'event-index': async (page) => {
    const processed = arg('--processed') || path.join(WEB, 'alan-shared-resources', 'csv processed');
    const runs = [];
    for (const [type, csv] of [['lessons', '02-beginners-photography-lessons.csv'], ['workshops', '03-photographic-workshops-near-me.csv']]) {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => typeof window.generateEventSchema === 'function', null, { timeout: 60000 });
      runs.push(await eventIndexRun(page, type, path.join(CSV, csv), processed));
    }
    return JSON.stringify(runs);
  },
  landings: async (page) => {
    const only = arg('--paths');
    // Selling pages take offers/ratings from this run's products (D) and review file (C) (Claude/Alan 3 Nov, 10).
    const sources = { productsDir: arg('--products') || null, reviewsCsv: arg('--reviews') || null };
    await page.evaluate((s) => { window.__LANDING_SOURCES = s; }, sources);
    await page.evaluate(() => loadLandingPagesList());
    if (only) await page.evaluate((list) => { LANDING_HOSTED_PATHS.splice(0, LANDING_HOSTED_PATHS.length, ...list); }, only.split(','));
    await page.evaluate(() => regenerateAllLandingPages());
    await page.evaluate(() => deployLandingHostedSchemas());
    return page.evaluate(() => String(landingDebugLog || '').split('\n').slice(-8).join('\n'));
  },
  'landing-one': async (page) => {
    const p = arg('--path') || '/photo-critique-online';
    const url = p === '/home' ? 'https://www.alanranger.com/home' : `https://www.alanranger.com${p}`;
    await page.waitForFunction(() => typeof window.generateLandingSchema === 'function', null, { timeout: 60000 });
    await page.evaluate(() => loadLandingPagesList());
    await page.evaluate(async (url) => {
      ['landingPageUrl', 'landingPageUrlFinal'].forEach((id) => {
        const input = document.getElementById(id);
        if (input) input.value = url;
      });
      await scanLandingPageMetadata();
      await generateLandingSchema();
    }, url);
    if (process.argv.includes('--deploy')) {
      await page.evaluate(() => deployLandingHostedSchemas());
    }
    return page.evaluate(() => String(landingDebugLog || '').split('\n').slice(-24).join('\n'));
  }
};

async function main() {
  if (!COMMANDS[COMMAND]) throw new Error(`usage: app-cli.mjs <${Object.keys(COMMANDS).join('|')}> --out <dir>`);
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-web-security', '--allow-file-access-from-files'] });
  const t0 = Date.now();
  try {
    const page = await openApp(browser);
    const log = await COMMANDS[COMMAND](page);
    const report = { command: COMMAND, out: OUT, seconds: Math.round((Date.now() - t0) / 1000), files_written: writes.length, files: writes, log };
    fs.writeFileSync(path.join(OUT, 'app-cli-report.json'), JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ command: COMMAND, files_written: writes.length, seconds: report.seconds }));
  } finally {
    await browser.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
