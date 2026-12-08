import { describe, expect, it } from 'vitest';
import { normalizeUnit, toCanonicalUnit } from './unit-conversion.util';

describe('unit-conversion.util', () => {
  it('normalizes Polish and English aliases consistently with backend UnitNormalization', () => {
    expect(normalizeUnit('szt.')).toBe('pcs');
    expect(normalizeUnit('pieces')).toBe('pcs');
    expect(normalizeUnit('op.')).toBe('pkg');
    expect(normalizeUnit('packages')).toBe('pkg');
    expect(normalizeUnit('grams')).toBe('g');
    expect(normalizeUnit('kilograms')).toBe('kg');
    expect(normalizeUnit('millilitres')).toBe('ml');
    expect(normalizeUnit('litry')).toBe('l');
    expect(normalizeUnit('łyżka')).toBe('tbsp');
    expect(toCanonicalUnit('')).toBe('pcs');
    expect(toCanonicalUnit('boch.')).toBe('boch.');
  });
});
