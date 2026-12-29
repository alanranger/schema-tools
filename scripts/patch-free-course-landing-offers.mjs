#!/usr/bin/env node
/**
 * Patch Course offers on free-online-photography-course_landing_schema.json only.
 * Prices from academy pricing API; FAQ and other graph nodes untouched.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildAcademyCourseOffers, fetchAcademyPricing } from './lib/academy-course-offers.mjs';

const SCHEMA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../alanranger-schema');
const FILE = path.join(SCHEMA_DIR, 'free-online-photography-course_landing_schema.json');
const PAGE_URL = 'https://www.alanranger.com/free-online-photography-course';
const COURSE_ID = `${PAGE_URL}#course`;

const raw = fs.readFileSync(FILE, 'utf8');
const doc = JSON.parse(raw);
const graph = doc['@graph'] || [];
const course = graph.find((n) => n && n['@id'] === COURSE_ID);
if (!course) throw new Error('Course node not found');

const faq = graph.find((n) => n && n['@type'] === 'FAQPage');
const faqBefore = faq ? JSON.stringify(faq) : null;
const offersBefore = JSON.stringify(course.offers || []);

const priced = await fetchAcademyPricing();
if (!priced?.pricing) throw new Error(`pricing unavailable: ${priced?.error || 'unknown'}`);
course.offers = buildAcademyCourseOffers(priced.pricing, PAGE_URL);

const faqAfter = faq ? JSON.stringify(faq) : null;
if (faqBefore !== faqAfter) throw new Error('FAQPage changed — aborting');

fs.writeFileSync(FILE, `${JSON.stringify(doc, null, 2)}\n`);

console.log(JSON.stringify({
  pricingUrl: 'https://alanranger-modules.vercel.app/api/academy/pricing',
  pricingSource: priced.source,
  pricingError: priced.error,
  pricingOk: !priced.error,
  offersBefore: JSON.parse(offersBefore),
  offersAfter: course.offers,
  faqUnchanged: true,
  offerCount: course.offers.length
}, null, 2));