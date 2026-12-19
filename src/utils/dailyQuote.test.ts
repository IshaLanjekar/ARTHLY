import test from 'node:test';
import assert from 'node:assert/strict';
import { FINANCIAL_QUOTES, getDailyQuote, getLocalDateKey } from './dailyQuote';

test('returns the exact same quote throughout the same calendar day', () => {
  const morning = new Date(2026, 11, 18, 7, 15, 0);
  const evening = new Date(2026, 11, 18, 23, 55, 0);

  assert.equal(getLocalDateKey(morning), getLocalDateKey(evening));
  assert.equal(getDailyQuote(morning), getDailyQuote(evening));
});

test('returns a different quote on consecutive calendar days', () => {
  const dayOne = new Date(2026, 11, 18, 12, 0, 0);
  const dayTwo = new Date(2026, 11, 19, 12, 0, 0);
  const dayThree = new Date(2026, 11, 20, 12, 0, 0);

  assert.notEqual(getDailyQuote(dayOne), getDailyQuote(dayTwo));
  assert.notEqual(getDailyQuote(dayTwo), getDailyQuote(dayThree));
});

test('quote list is non-empty and every selected quote belongs to curated list', () => {
  assert.ok(FINANCIAL_QUOTES.length >= 20);
  const quote = getDailyQuote(new Date(2026, 0, 15));
  assert.ok(FINANCIAL_QUOTES.includes(quote));
});
