import { describe, expect, it } from 'vitest';
import { MAX_REST_SECONDS, MIN_REST_SECONDS, parseRest } from './restTimer';

describe('WR-14 typing a rest time', () => {
  it('reads minutes and seconds', () => {
    expect(parseRest('2:30')).toBe(150);
    expect(parseRest(' 0:45 ')).toBe(45);
    expect(parseRest('2.30')).toBe(150); // numeric keyboards without a colon
    expect(parseRest('10:00')).toBe(600);
  });
  it('reads a small bare number as minutes and a larger one as seconds', () => {
    expect(parseRest('3')).toBe(180);
    expect(parseRest('10')).toBe(600);
    expect(parseRest('90')).toBe(90);
    expect(parseRest('120')).toBe(120);
  });
  it('keeps the result between 15 seconds and 60 minutes', () => {
    expect(parseRest('0:05')).toBe(MIN_REST_SECONDS);
    expect(parseRest('11')).toBe(MIN_REST_SECONDS);
    expect(parseRest('99:00')).toBe(MAX_REST_SECONDS);
    expect(parseRest('9999')).toBe(MAX_REST_SECONDS);
  });
  it('rejects what is not a time, so the old value stays', () => {
    for (const bad of ['', 'abc', '2:75', '1:2:3', '-3', '0', '0:00', '2:']) expect(parseRest(bad)).toBeNull();
  });
});
