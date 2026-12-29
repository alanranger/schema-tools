import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAcademyCourseOffers } from './academy-course-offers.mjs';

test('Course offers always include trial, monthly £8.99, annual £79', () => {
  const offers = buildAcademyCourseOffers(null, 'https://www.alanranger.com/free-online-photography-course');
  assert.equal(offers.length, 3);
  assert.equal(offers[0].name, '14-day free trial');
  assert.equal(offers[1].name, 'Monthly membership');
  assert.equal(offers[1].price, '8.99');
  assert.equal(offers[1].priceSpecification.billingDuration, 1);
  assert.equal(offers[1].priceSpecification.unitCode, 'MON');
  assert.equal(offers[2].name, 'Annual membership');
  assert.equal(offers[2].price, '79.00');
  assert.equal(offers[2].priceSpecification.billingDuration, 'P1Y');
  assert.equal(offers[2].priceSpecification.unitCode, 'ANN');
});
