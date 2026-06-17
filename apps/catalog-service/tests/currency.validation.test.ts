import assert from 'node:assert/strict';
import test from 'node:test';
import {
  catalogPriceCurrencySchema,
  productPriceCurrencySchema,
  variantPriceCurrencySchema,
} from '../src/validation/currency.js';

test('normalizes lowercase catalog currency codes to uppercase', () => {
  assert.equal(catalogPriceCurrencySchema.parse('usd'), 'USD');
  assert.equal(catalogPriceCurrencySchema.parse('eur'), 'EUR');
  assert.equal(catalogPriceCurrencySchema.parse('azn'), 'AZN');
});

test('preserves uppercase catalog currency codes', () => {
  assert.equal(catalogPriceCurrencySchema.parse('USD'), 'USD');
});

test('normalizes product and variant creation currency consistently', () => {
  assert.equal(productPriceCurrencySchema.parse('usd'), 'USD');
  assert.equal(variantPriceCurrencySchema.parse('eur'), 'EUR');
});

test('keeps product and variant default currency as USD', () => {
  assert.equal(productPriceCurrencySchema.parse(undefined), 'USD');
  assert.equal(variantPriceCurrencySchema.parse(undefined), 'USD');
});

test('rejects malformed currency codes before persistence', () => {
  assert.equal(catalogPriceCurrencySchema.safeParse('US').success, false);
  assert.equal(catalogPriceCurrencySchema.safeParse('US1').success, false);
});
