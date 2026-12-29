/** Academy Course offers for /free-online-photography-course — prices from modules API. */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PRICING_URL = 'https://alanranger-modules.vercel.app/api/academy/pricing';
const require = createRequire(import.meta.url);
const ACADEMY_PRICING_LIB = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../../Academy/alanranger-academy-assesment/lib/academy-pricing.js'
);

function fallbackPricing() {
  const { publicPricingPayload } = require(ACADEMY_PRICING_LIB);
  return publicPricingPayload(false);
}

export async function fetchAcademyPricing() {
  try {
    const res = await fetch(PRICING_URL, {
      cache: 'no-store',
      headers: { Accept: 'application/json' }
    });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && ct.includes('application/json')) {
      const pricing = await res.json();
      if (pricing?.monthly?.gbp != null) {
        return { pricing, source: `API ${PRICING_URL}`, error: null };
      }
      return { pricing: fallbackPricing(), source: 'fallback academy-pricing.js', error: 'API JSON missing monthly.gbp' };
    }
    return {
      pricing: fallbackPricing(),
      source: 'fallback academy-pricing.js',
      error: res.ok ? `API content-type ${ct}` : `API HTTP ${res.status}`
    };
  } catch (err) {
    try {
      return { pricing: fallbackPricing(), source: 'fallback academy-pricing.js', error: err.message || String(err) };
    } catch (fbErr) {
      return { pricing: null, source: 'none', error: fbErr.message || String(fbErr) };
    }
  }
}

/** @param {string} pageUrl */
export function buildAcademyCourseOffers(pricing, pageUrl) {
  const trialDays = pricing?.trial?.days ?? 14;
  const trialPrice = String(pricing?.trial?.gbp ?? 0);
  const monthlyPrice = Number(pricing?.monthly?.gbp ?? 8.99).toFixed(2);
  const annualPrice = Number(pricing?.annual?.gbp ?? 79).toFixed(2);
  const base = {
    availability: 'https://schema.org/InStock',
    url: pageUrl
  };
  const offers = [
    {
      '@type': 'Offer',
      category: 'Free',
      name: `${trialDays}-day free trial`,
      price: trialPrice,
      priceCurrency: 'GBP',
      ...base
    },
    {
      '@type': 'Offer',
      category: 'Subscription',
      name: 'Monthly membership',
      price: monthlyPrice,
      priceCurrency: 'GBP',
      ...base,
      priceSpecification: {
        '@type': 'UnitPriceSpecification',
        price: monthlyPrice,
        priceCurrency: 'GBP',
        billingDuration: 1,
        unitCode: 'MON'
      }
    },
    {
      '@type': 'Offer',
      category: 'Subscription',
      name: 'Annual membership',
      price: annualPrice,
      priceCurrency: 'GBP',
      ...base,
      priceSpecification: {
        '@type': 'UnitPriceSpecification',
        price: annualPrice,
        priceCurrency: 'GBP',
        billingDuration: 'P1Y',
        unitCode: 'ANN'
      }
    }
  ];
  if (offers.length !== 3 || !offers.some((o) => /monthly/i.test(o.name))) {
    throw new Error('Course offers must include trial, monthly and annual');
  }
  return offers;
}

/** Config slice for LANDING_COURSE_PAGES (no hard-coded GBP). */
export function academyCoursePageStaticCfg() {
  return { educationalLevel: 'Beginner to Advanced', courseWorkload: 'PT15H' };
}
