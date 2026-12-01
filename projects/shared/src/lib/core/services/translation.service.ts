import { Injectable, signal, inject, computed } from '@angular/core';
import { LanguageDto } from '../../models/language.models';
import {
  LocaleLoader,
  LocaleLoaders,
  PluralBaseKey,
  SupportedLang,
  TRANSLATION_LOADERS,
  TranslationDictionary,
  TranslationKey,
  TranslationParams,
} from '../i18n/translation.types';
import { LANGUAGE_CHANGE_CLEANUP, LanguageChangeCleanupFn } from '../tokens/language-change-cleanup.token';
import { registerApiErrorTranslator } from '../utils/api-error.util';
import { AuthService } from './auth.service';
import { ProfileService } from './profile.service';

const STORAGE_LANG_KEY = 'granary_lang';

const SUPPORTED_LANGUAGES: readonly LanguageDto[] = [
  { id: 'pl', code: 'pl', name: 'Polski', flagEmoji: '🇵🇱', isDefault: true },
  { id: 'en', code: 'en', name: 'English', flagEmoji: '🇬🇧', isDefault: false },
];

const SHARED_LOADERS: Record<SupportedLang, LocaleLoader> = {
  pl: () => import('../../i18n/pl.json'),
  en: () => import('../../i18n/en.json'),
};

function getStoredLang(): string | null {
  try {
    return typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function'
      ? localStorage.getItem(STORAGE_LANG_KEY)
      : null;
  } catch {
    return null;
  }
}

function setStoredLang(lang: SupportedLang): void {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem(STORAGE_LANG_KEY, lang);
    }
  } catch {
  }
}

function unwrapModule(
  mod: TranslationDictionary | { default: TranslationDictionary }
): TranslationDictionary {
  return 'default' in mod && typeof mod.default === 'object' && mod.default !== null
    ? (mod.default as TranslationDictionary)
    : (mod as TranslationDictionary);
}

function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, token: string) => {
    const value = params[token];
    return value !== undefined ? String(value) : match;
  });
}

@Injectable({ providedIn: 'root' })
export class TranslationService {
  private readonly authService = inject(AuthService, { optional: true });
  private readonly profileService = inject(ProfileService, { optional: true });
  private readonly appLoaders: readonly LocaleLoaders[] =
    inject(TRANSLATION_LOADERS, { optional: true }) ?? [];
  private readonly langCleanups: readonly LanguageChangeCleanupFn[] =
    inject(LANGUAGE_CHANGE_CLEANUP, { optional: true }) ?? [];

  private readonly cache = new Map<SupportedLang, TranslationDictionary>();
  private readonly pluralRules = new Map<SupportedLang, Intl.PluralRules>();
  private loadSeq = 0;

  readonly availableLanguages = signal<readonly LanguageDto[]>(SUPPORTED_LANGUAGES);
  readonly currentLang = signal<SupportedLang>(this.getInitialLang());
  readonly dictionary = signal<TranslationDictionary>({});

  readonly currentLanguageDetails = computed(() =>
    this.availableLanguages().find(l => l.code === this.currentLang())
  );

  constructor() {
    registerApiErrorTranslator(code => this.tryTranslate(`errors.${code}`));
    if (typeof document !== 'undefined') {
      document.documentElement.lang = this.currentLang();
    }
  }

  async init(): Promise<void> {
    const lang = this.currentLang();
    const dict = await this.loadLocale(lang);
    if (this.currentLang() === lang) {
      this.dictionary.set(dict);
    }
  }

  translate(key: TranslationKey, params?: TranslationParams): string {
    const template = this.dictionary()[key] ?? key;
    return interpolate(template, params);
  }

  tryTranslate(key: string, params?: TranslationParams): string | undefined {
    const template = this.dictionary()[key];
    return template !== undefined ? interpolate(template, params) : undefined;
  }

  plural(baseKey: PluralBaseKey, count: number, params?: TranslationParams): string {
    const lang = this.currentLang();
    const dict = this.dictionary();
    let rules = this.pluralRules.get(lang);
    if (!rules) {
      rules = new Intl.PluralRules(lang);
      this.pluralRules.set(lang, rules);
    }

    const category = rules.select(count);
    const template =
      dict[`${baseKey}.${category}`] ??
      dict[`${baseKey}.other`] ??
      dict[`${baseKey}.many`] ??
      dict[`${baseKey}.one`] ??
      baseKey;

    return interpolate(template, { count, ...params });
  }

  async setLanguage(langCode: string, syncBackend = true): Promise<void> {
    const normalized = this.normalizeLang(langCode);
    if (normalized === this.currentLang()) {
      return;
    }

    const seq = ++this.loadSeq;
    const dict = await this.loadLocale(normalized);
    if (seq !== this.loadSeq) {
      return;
    }

    await Promise.all(
      this.langCleanups.map(async cleanup => {
        try {
          await cleanup(normalized);
        } catch (err: unknown) {
          console.warn('[TranslationService] Language cleanup hook failed:', err);
        }
      })
    );
    if (seq !== this.loadSeq) {
      return;
    }

    setStoredLang(normalized);
    if (typeof document !== 'undefined') {
      document.documentElement.lang = normalized;
    }

    this.dictionary.set(dict);
    this.currentLang.set(normalized);

    if (syncBackend && this.authService?.isAuthenticated() && this.profileService) {
      this.profileService.updateLanguage(normalized).subscribe({
        error: (err: unknown) => console.warn('[TranslationService] Language sync failed:', err),
      });
    }
  }

  private async loadLocale(lang: SupportedLang): Promise<TranslationDictionary> {
    const cached = this.cache.get(lang);
    if (cached) return cached;

    const loaders: LocaleLoader[] = [SHARED_LOADERS[lang]];
    for (const group of this.appLoaders) {
      const loader = group[lang];
      if (loader) loaders.push(loader);
    }

    const parts = await Promise.all(loaders.map(load => load().then(unwrapModule)));
    const merged: TranslationDictionary = Object.assign({}, ...parts);
    this.cache.set(lang, merged);
    return merged;
  }

  private normalizeLang(code: string | null | undefined): SupportedLang {
    const primary = (code ?? '').trim().toLowerCase().split(/[-_]/)[0];
    return primary === 'en' ? 'en' : 'pl';
  }

  private getInitialLang(): SupportedLang {
    const saved = getStoredLang();
    if (saved) return this.normalizeLang(saved);
    const browser = (
      typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'pl'
    )
      .trim()
      .toLowerCase();
    return browser.startsWith('pl') ? 'pl' : 'en';
  }
}
