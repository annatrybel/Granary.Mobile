import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { provideTranslations, TranslationService } from '@granary/shared';
import plTranslations from '../i18n/pl.json';
import enTranslations from '../i18n/en.json';
import { AdminLoginComponent } from './admin-login.component';

describe('AdminLoginComponent', () => {
  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [AdminLoginComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslations({
          pl: () => Promise.resolve(plTranslations),
          en: () => Promise.resolve(enTranslations),
        }),
      ],
    });

    const translationService = TestBed.inject(TranslationService);
    await translationService.setLanguage('pl', false);
  });

  it('matches the admin panel design system, avoids hardcoded "Smart Pantry Console", and provides a language switcher', () => {
    const fixture = TestBed.createComponent(AdminLoginComponent);
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const html = root.innerHTML;
    const text = root.textContent ?? '';

    expect(text).not.toContain('Smart Pantry Console');
    expect(html).not.toContain('bg-slate-900');
    expect(html).not.toContain('amber-500');

    const hasLanguageSwitcher =
      root.querySelector('[data-testid="language-switcher"]') !== null ||
      root.querySelector('app-language-flag') !== null ||
      Array.from(root.querySelectorAll('button')).some(btn =>
        /^(pl|en|polski|english)$/i.test((btn.textContent ?? '').trim()),
      );
    expect(hasLanguageSwitcher).toBe(true);
  });
});
