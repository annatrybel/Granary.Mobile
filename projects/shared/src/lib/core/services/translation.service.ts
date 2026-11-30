import { Injectable, signal, inject, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Subscription } from 'rxjs';
import { API_BASE_URL } from '../tokens/api-base-url.token';
import { LanguageDto } from '../../models/language.models';
import { AuthService } from './auth.service';
import { ProfileService } from './profile.service';

const FALLBACK_LANGUAGES: LanguageDto[] = [
  { id: 'pl', code: 'pl', name: 'Polski', flagEmoji: '🇵🇱', isDefault: true },
  { id: 'en', code: 'en', name: 'English', flagEmoji: '🇬🇧', isDefault: false }
];

@Injectable({
  providedIn: 'root'
})
export class TranslationService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);
  private readonly authService = inject(AuthService, { optional: true });
  private readonly profileService = inject(ProfileService);
  private readonly STORAGE_LANG_KEY = 'granary_lang';
  private readonly STORAGE_DICT_PREFIX = 'granary_dict_';
  private translationsSub?: Subscription;

  readonly availableLanguages = signal<LanguageDto[]>([]);
  readonly currentLang = signal<string>(this.getInitialLang());
  readonly dictionary = signal<Record<string, string>>(this.getCachedDictionary(this.getInitialLang()));

  readonly currentLanguageDetails = computed(() =>
    this.availableLanguages().find((l: LanguageDto) => l.code === this.currentLang())
  );

  constructor() {
    this.fetchLanguages();
    this.loadTranslations(this.currentLang());

    if (typeof document !== 'undefined') {
      document.documentElement.lang = this.currentLang();
    }
  }

  translate(key: string, defaultVal?: string): string {
    return this.dictionary()[key] ?? defaultVal ?? key;
  }

  setLanguage(langCode: string, syncBackend = true): void {
    this.currentLang.set(langCode);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(this.STORAGE_LANG_KEY, langCode);
    }
    this.dictionary.set(this.getCachedDictionary(langCode));

    if (typeof document !== 'undefined') {
      document.documentElement.lang = langCode;
    }

    this.loadTranslations(langCode);

    if (syncBackend && this.authService?.isAuthenticated()) {
      this.profileService.updateLanguage(langCode).subscribe({
        error: (err: unknown) => console.warn('[TranslationService] Błąd synchronizacji języka:', err)
      });
    }
  }

  loadTranslations(langCode: string): void {
    this.translationsSub?.unsubscribe();
    const url = `${this.apiBaseUrl}/translations/${langCode}`;
    this.translationsSub = this.http.get<Record<string, string>>(url).subscribe({
      next: (dict: Record<string, string>) => {
        const normalized = dict || {};
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(`${this.STORAGE_DICT_PREFIX}${langCode}`, JSON.stringify(normalized));
        }
        if (this.currentLang() === langCode) {
          this.dictionary.set(normalized);
        }
      },
      error: (err: unknown) => console.error('Błąd pobierania słownika:', err)
    });
  }

  fetchLanguages(): void {
    this.http.get<LanguageDto[]>(`${this.apiBaseUrl}/languages`).subscribe({
      next: response => {
        const languages = Array.isArray(response) ? response : [];
        this.availableLanguages.set(languages.length > 0 ? languages : FALLBACK_LANGUAGES);
      },
      error: (err: unknown) => {
        console.warn('Błąd pobierania listy języków:', err);
        this.availableLanguages.set(FALLBACK_LANGUAGES);
      }
    });
  }

  private getInitialLang(): string {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem(this.STORAGE_LANG_KEY) : null;
    if (saved) return saved;
    const browser = typeof navigator !== 'undefined' ? navigator.language.slice(0, 2).toLowerCase() : 'pl';
    return browser === 'pl' ? 'pl' : 'en';
  }

  private getCachedDictionary(langCode: string): Record<string, string> {
    try {
      if (typeof localStorage === 'undefined') return {};
      const item = localStorage.getItem(`${this.STORAGE_DICT_PREFIX}${langCode}`);
      return item ? JSON.parse(item) : {};
    } catch {
      return {};
    }
  }
}