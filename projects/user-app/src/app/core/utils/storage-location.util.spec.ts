import { describe, expect, it } from 'vitest';
import {
  isPantryLocationName,
  normalizeStorageLocation,
  toPolishLocationName,
  toStorageKind,
  toStorageLocationEnum
} from './storage-location.util';

describe('storage-location.util', () => {
  it('normalizes English enums, Polish names (with and without diacritics), and numeric codes', () => {
    expect(normalizeStorageLocation('Freezer')).toBe('Freezer');
    expect(normalizeStorageLocation('Zamrażarka')).toBe('Freezer');
    expect(normalizeStorageLocation('zamrazarka')).toBe('Freezer');
    expect(normalizeStorageLocation('2')).toBe('Freezer');

    expect(normalizeStorageLocation('Pantry')).toBe('Pantry');
    expect(normalizeStorageLocation('Spiżarnia')).toBe('Pantry');
    expect(normalizeStorageLocation('spizarnia')).toBe('Pantry');
    expect(normalizeStorageLocation('1')).toBe('Pantry');

    expect(normalizeStorageLocation('Fridge')).toBe('Fridge');
    expect(normalizeStorageLocation('Lodówka')).toBe('Fridge');
    expect(normalizeStorageLocation('lodowka')).toBe('Fridge');
    expect(normalizeStorageLocation('0')).toBe('Fridge');

    expect(normalizeStorageLocation('', null, undefined, 'unknown')).toBeNull();
  });

  it('prefers earlier recognized arguments over later fallback values', () => {
    expect(normalizeStorageLocation('Fridge', 'Spiżarnia')).toBe('Fridge');
    expect(normalizeStorageLocation(undefined, 'Zamrażarka')).toBe('Freezer');
  });

  it('maps between enum, Polish display names, and dashboard storage kind with fallbacks', () => {
    expect(toStorageLocationEnum('Zamrażarka')).toBe('Freezer');
    expect(toStorageLocationEnum(undefined, 'Pantry')).toBe('Pantry');

    expect(toPolishLocationName('Freezer')).toBe('Zamrażarka');
    expect(toPolishLocationName('1')).toBe('Spiżarnia');
    expect(toPolishLocationName(undefined)).toBe('Lodówka');
    expect(toPolishLocationName(undefined, 'Spiżarnia')).toBe('Spiżarnia');

    expect(toStorageKind('2', 'Lodówka')).toBe('freezer');
    expect(toStorageKind(undefined, 'Spiżarnia')).toBe('pantry');
    expect(toStorageKind(undefined, undefined)).toBe('fridge');

    expect(isPantryLocationName('Lodówka')).toBe(true);
    expect(isPantryLocationName('all')).toBe(false);
  });
});
