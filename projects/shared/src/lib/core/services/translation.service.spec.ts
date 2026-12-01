import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { provideTranslations } from '../i18n/translation.types';
import { LANGUAGE_CHANGE_CLEANUP } from '../tokens/language-change-cleanup.token';
import { extractApiError } from '../utils/api-error.util';
import { PrettyUnitPipe } from '../../ui/pipes/pretty-unit.pipe';
import { TranslationService } from './translation.service';

describe('TranslationService, PrettyUnitPipe, and extractApiError', () => {
  let cleanupSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    cleanupSpy = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        provideTranslations({
          pl: async () => ({ 'common.save': 'Zapisz (app)' }),
          en: async () => ({ 'common.save': 'Save (app)' }),
        }),
        { provide: LANGUAGE_CHANGE_CLEANUP, multi: true, useValue: cleanupSpy },
      ],
    });
  });

  it('loads merged shared + app locales on init() and formats Polish/English plurals', async () => {
    const service = TestBed.inject(TranslationService);
    await service.init();
    await service.setLanguage('pl', false);
    cleanupSpy.mockClear();

    expect(service.currentLang()).toBe('pl');
    expect(service.translate('common.save')).toBe('Zapisz (app)');
    expect(service.translate('common.cancel')).toBe('Anuluj');
    expect(service.plural('common.days', 1)).toBe('1 dzień');
    expect(service.plural('common.days', 2)).toBe('2 dni');
    expect(service.plural('common.days', 5)).toBe('5 dni');
    expect(service.plural('common.servings', 1)).toBe('1 porcja');
    expect(service.plural('common.servings', 3)).toBe('3 porcje');
    expect(service.plural('common.servings', 5)).toBe('5 porcji');

    await service.setLanguage('en', false);

    expect(service.currentLang()).toBe('en');
    expect(service.translate('common.save')).toBe('Save (app)');
    expect(service.plural('common.days', 1)).toBe('1 day');
    expect(service.plural('common.days', 4)).toBe('4 days');
    expect(service.plural('common.servings', 1)).toBe('1 serving');
    expect(service.plural('common.servings', 5)).toBe('5 servings');
    expect(cleanupSpy).toHaveBeenCalledOnce();
    expect(cleanupSpy).toHaveBeenCalledWith('en');
  });

  it('early-returns in setLanguage() when langCode matches currentLang', async () => {
    const service = TestBed.inject(TranslationService);
    await service.init();
    await service.setLanguage('pl', false);
    cleanupSpy.mockClear();

    await service.setLanguage('pl', false);
    await service.setLanguage('pl-PL', false);

    expect(cleanupSpy).not.toHaveBeenCalled();
  });

  it('formats canonical and legacy units via PrettyUnitPipe in the active language', async () => {
    const service = TestBed.inject(TranslationService);
    await service.init();
    await service.setLanguage('pl', false);

    const pipe = TestBed.runInInjectionContext(() => new PrettyUnitPipe());
    expect(pipe.transform(2, 'pcs')).toBe('2 szt.');
    expect(pipe.transform(1, 'pkg')).toBe('1 op.');
    expect(pipe.transform(1500, 'g')).toBe('1.5 kg');
    expect(pipe.transform(0.5, 'l')).toBe('500 ml');

    await service.setLanguage('en', false);
    expect(pipe.transform(2, 'pcs')).toBe('2 pcs');
    expect(pipe.transform(2, 'szt.')).toBe('2 pcs');
    expect(pipe.transform(1, 'op.')).toBe('1 pkg');
  });

  it('maps backend ServiceError.Code in ProblemDetails.type to localized errors.<Code>', async () => {
    const service = TestBed.inject(TranslationService);
    await service.init();
    await service.setLanguage('pl', false);

    const apiError = {
      error: {
        type: 'Auth.InvalidCredentials',
        detail: 'Raw Polish backend message',
      },
    };

    expect(extractApiError(apiError, 'Fallback')).toBe('Nieprawidłowy e-mail, nazwa użytkownika lub hasło.');

    await service.setLanguage('en', false);
    expect(extractApiError(apiError, 'Fallback')).toBe('Invalid email, username, or password.');

    const invalidCatTrans = { error: { type: 'Category.InvalidTranslations' } };
    expect(extractApiError(invalidCatTrans, 'Fallback')).toBe('Invalid category translations format.');
    await service.setLanguage('pl', false);
    expect(extractApiError(invalidCatTrans, 'Fallback')).toBe('Nieprawidłowy format tłumaczeń kategorii.');
  });

  it('awaits async cleanup hooks before mutating currentLang and handles cleanup rejections safely', async () => {
    const langSpy = vi.spyOn(navigator, 'language', 'get').mockReturnValue('pl-PL');
    let cleanupFinished = false;
    let resolveCleanup!: () => void;
    const asyncCleanup = vi.fn(
      () =>
        new Promise<void>(resolve => {
          resolveCleanup = () => {
            cleanupFinished = true;
            resolve();
          };
        })
    );
    const rejectingCleanup = vi.fn(() => Promise.reject(new Error('cleanup boom')));

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideTranslations({
          pl: async () => ({ 'common.save': 'Zapisz' }),
          en: async () => ({ 'common.save': 'Save' }),
        }),
        { provide: LANGUAGE_CHANGE_CLEANUP, multi: true, useValue: asyncCleanup },
        { provide: LANGUAGE_CHANGE_CLEANUP, multi: true, useValue: rejectingCleanup },
      ],
    });

    const service = TestBed.inject(TranslationService);
    await service.init();
    expect(service.currentLang()).toBe('pl');

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const switchPromise = service.setLanguage('en', false);

    // Wait for loadLocale to resolve and cleanups to be invoked
    await vi.waitFor(() => expect(asyncCleanup).toHaveBeenCalledOnce());

    expect(cleanupFinished).toBe(false);
    expect(service.currentLang()).toBe('pl');
    expect(document.documentElement.lang).toBe('pl');

    resolveCleanup();
    await switchPromise;

    expect(cleanupFinished).toBe(true);
    expect(service.currentLang()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(warnSpy).toHaveBeenCalled();
    warnSpy.mockRestore();
    langSpy.mockRestore();
  });

  it('does not mutate localStorage, html lang, or currentLang if loadLocale fails', async () => {
    const store = new Map<string, string>([['granary_lang', 'pl']]);
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    });

    try {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        providers: [
          provideTranslations({
            pl: async () => ({ 'common.save': 'Zapisz' }),
            en: async () => {
              throw new Error('chunk failed');
            },
          }),
        ],
      });

      const service = TestBed.inject(TranslationService);
      await service.init();
      expect(service.currentLang()).toBe('pl');

      await expect(service.setLanguage('en', false)).rejects.toThrow('chunk failed');

      expect(service.currentLang()).toBe('pl');
      expect(store.get('granary_lang')).toBe('pl');
      expect(document.documentElement.lang).toBe('pl');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('defaults non-Polish browser locales (e.g. de-DE, fr, uk) to English and pl-PL to Polish', () => {
    const langSpy = vi.spyOn(navigator, 'language', 'get');

    try {
      langSpy.mockReturnValue('de-DE');
      TestBed.resetTestingModule();
      expect(TestBed.inject(TranslationService).currentLang()).toBe('en');

      langSpy.mockReturnValue('uk');
      TestBed.resetTestingModule();
      expect(TestBed.inject(TranslationService).currentLang()).toBe('en');

      langSpy.mockReturnValue('pl-PL');
      TestBed.resetTestingModule();
      expect(TestBed.inject(TranslationService).currentLang()).toBe('pl');
    } finally {
      langSpy.mockRestore();
    }
  });
});
