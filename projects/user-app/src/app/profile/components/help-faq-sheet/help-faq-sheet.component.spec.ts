import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { provideTranslations, TranslationService } from '@granary/shared';
import plTranslations from '../../../i18n/pl.json';
import enTranslations from '../../../i18n/en.json';
import { HelpFaqSheetComponent } from './help-faq-sheet.component';

describe('HelpFaqSheetComponent', () => {
  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [HelpFaqSheetComponent],
      providers: [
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

  it('does not display a household members FAQ question and expands an existing FAQ item by default', () => {
    const fixture = TestBed.createComponent(HelpFaqSheetComponent);
    fixture.componentRef.setInput('userEmail', 'user@granary.test');
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';

    expect(text.toLowerCase()).not.toContain('domownik');
    expect(text).toContain('Zero-Waste');
    expect(text).toContain('algorytm porównuje produkty');
  });
});
