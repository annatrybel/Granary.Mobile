import { InjectionToken } from '@angular/core';
import type { SupportedLang } from '../i18n/translation.types';

export type LanguageChangeCleanupFn = (nextLang: SupportedLang) => void | Promise<void>;

export const LANGUAGE_CHANGE_CLEANUP = new InjectionToken<LanguageChangeCleanupFn[]>(
  'LANGUAGE_CHANGE_CLEANUP'
);
