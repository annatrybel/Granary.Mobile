import { describe, expect, it } from 'vitest';
import type { SharedTranslationKey } from '../core/i18n/translation.types';
import pl from './pl.json';
import en from './en.json';

type AssertExactKeys =
  keyof typeof pl extends SharedTranslationKey
    ? SharedTranslationKey extends keyof typeof pl
      ? true
      : never
    : never;

const _sharedKeysMatchJson: AssertExactKeys = true;

function extractPlaceholders(value: string): string[] {
  return [...value.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();
}

describe('shared locale integrity', () => {
  it('keeps SharedTranslationKey in exact sync with pl.json', () => {
    expect(_sharedKeysMatchJson).toBe(true);
  });

  it('has identical key sets in pl.json and en.json', () => {
    const plKeys = Object.keys(pl).sort();
    const enKeys = Object.keys(en).sort();
    expect(enKeys).toEqual(plKeys);
  });

  it('has no empty values in pl.json or en.json', () => {
    for (const [key, value] of Object.entries(pl)) {
      expect(value.trim(), `pl.json key "${key}" is empty`).not.toBe('');
    }
    for (const [key, value] of Object.entries(en)) {
      expect(value.trim(), `en.json key "${key}" is empty`).not.toBe('');
    }
  });

  it('has identical {placeholder} sets for every key', () => {
    const enMap = en as Record<string, string>;
    for (const [key, plValue] of Object.entries(pl)) {
      const enValue = enMap[key] ?? '';
      expect(
        extractPlaceholders(enValue),
        `Placeholder mismatch for key "${key}"`
      ).toEqual(extractPlaceholders(plValue));
    }
  });
});
