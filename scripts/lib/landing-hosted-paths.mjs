import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const LANDING_PAGES_FILE = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../alanranger-schema/landings-pages.json'
);

function loadLandingHostedPaths() {
  const raw = JSON.parse(fs.readFileSync(LANDING_PAGES_FILE, 'utf8'));
  if (!Array.isArray(raw.paths) || !raw.paths.length) {
    throw new Error(`landings-pages.json has no paths: ${LANDING_PAGES_FILE}`);
  }
  return raw.paths.slice();
}

/** Landing paths from alanranger-schema/landings-pages.json (not a hard-coded list). */
export const LANDING_HOSTED_PATHS = loadLandingHostedPaths();

export const LANDING_FAQ_EXPECT_ZERO = [
  '/awards-and-qualifications',
  '/contact-us-alan-ranger-photography',
  '/copyright-policy-alan-ranger',
  '/data-privacy-policy',
  '/free-photography-tips',
  '/gallery-image-portfolios',
  '/help-portrait-uk-coventry',
  '/help-site-map',
  '/newsletter-signup-form',
  '/outdoor-photography-exposure-calculator',
  '/photography-equipment-recommendations',
  '/photography-special-offers',
  '/schedule-an-appointment',
  '/terms-and-conditions',
  '/testimonials-customer-reviews',
  '/website-cookie-policy',
  '/website-terms-and-conditions',
  '/which-photography-style-is-right-for-you'
];

export const LANDING_FAQ_KEEP = {
  '/batsford-arboretum-photography': 7,
  '/beginners-photography-classes': 9,
  '/beginners-portrait-photography-course': 11,
  '/bluebell-woods-near-me': 6,
  '/corporate-photography-training': 8,
  '/fine-art-prints': 7,
  '/free-online-photography-course': 12,
  '/course-finder-photography-classes-near-me': 10,
  '/hire-a-professional-photographer-in-coventry': 8,
  '/jaguar-land-rover-els': 6,
  '/landscape-photography-workshops': 11,
  '/photo-editing-course-coventry': 10,
  '/photography-courses-coventry': 8,
  '/photography-gift-vouchers': 11,
  '/photography-lessons-online-121': 10,
  '/photography-mentoring-online-assignments': 10,
  '/photography-payment-plan': 11,
  '/photography-tuition-services': 8,
  '/photography-workshops': 9,
  '/photography-workshops-near-me': 7,
  '/private-photography-lessons': 10,
  '/professional-commercial-photographer-coventry': 8,
  '/professional-photographer-near-me': 11,
  '/property-photographer-coventry': 8,
  '/rps-courses-mentoring-distinctions': 10
};

export function landingPathToSlug(p) {
  const path = String(p || '').replace(/\/+$/, '') || '/home';
  const trimmed = path.replace(/^\//, '');
  return (trimmed || 'home').replace(/\//g, '-');
}

export function landingFileName(p) {
  return `${landingPathToSlug(p)}_landing_schema.json`;
}
