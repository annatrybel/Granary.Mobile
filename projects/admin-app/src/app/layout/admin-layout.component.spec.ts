import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { API_BASE_URL, provideTranslations, TranslationService } from '@granary/shared';
import { AdminLayoutComponent } from './admin-layout.component';

function getElement(root: unknown): HTMLElement {
  if (!(root instanceof HTMLElement)) {
    throw new Error('Expected component fixture root to be an HTMLElement');
  }
  return root;
}

function queryButton(root: HTMLElement, selector: string): HTMLButtonElement {
  const el = root.querySelector(selector);
  if (!(el instanceof HTMLButtonElement)) {
    throw new Error(`Expected HTMLButtonElement for selector: ${selector}`);
  }
  return el;
}

function queryButtons(root: HTMLElement, selector: string): HTMLButtonElement[] {
  return Array.from(root.querySelectorAll(selector)).filter(
    (el): el is HTMLButtonElement => el instanceof HTMLButtonElement,
  );
}

describe('AdminLayoutComponent', () => {
  let httpMock: HttpTestingController;
  let translationService: TranslationService;

  const flushIdleSyncStatus = (): void => {
    httpMock.expectOne('/api/translations/sync-ai/status').flush({
      jobId: null,
      state: 'Idle',
      currentStage: null,
      productsCount: 0,
      categoriesCount: 0,
      dietsCount: 0,
      recipesCount: 0,
      totalCount: 0,
      message: null,
      errors: [],
      startedAtUtc: null,
      completedAtUtc: null,
    });
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdminLayoutComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: '/api' },
        provideTranslations({
          pl: () => import('../i18n/pl.json'),
          en: () => import('../i18n/en.json'),
        }),
      ],
    }).compileComponents();

    translationService = TestBed.inject(TranslationService);
    await translationService.init();
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('opens language dropdown with all available languages and switches language on selection', () => {
    const setLangSpy = vi.spyOn(translationService, 'setLanguage').mockResolvedValue();

    const fixture = TestBed.createComponent(AdminLayoutComponent);
    fixture.detectChanges();
    flushIdleSyncStatus();

    const root = getElement(fixture.nativeElement);
    const trigger = queryButton(root, 'button[aria-haspopup="listbox"]');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(root.querySelector('[role="listbox"]')).toBeNull();

    trigger.click();
    fixture.detectChanges();

    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const options = queryButtons(root, '[role="option"]');
    expect(options.length).toBe(translationService.availableLanguages().length);
    expect(root.querySelectorAll('app-language-flag').length).toBeGreaterThanOrEqual(3);

    const englishOption = options.find((btn) => btn.textContent?.includes('English'));
    expect(englishOption).toBeDefined();
    englishOption?.click();
    fixture.detectChanges();

    expect(setLangSpy).toHaveBeenCalledWith('en', true);
    expect(root.querySelector('[role="listbox"]')).toBeNull();
  });

  it('closes the language dropdown on Escape key and outside-click backdrop', () => {
    const fixture = TestBed.createComponent(AdminLayoutComponent);
    fixture.detectChanges();
    flushIdleSyncStatus();

    const root = getElement(fixture.nativeElement);
    const trigger = queryButton(root, 'button[aria-haspopup="listbox"]');

    // Open and dismiss via Escape
    trigger.click();
    fixture.detectChanges();
    expect(root.querySelector('[role="listbox"]')).not.toBeNull();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    fixture.detectChanges();
    expect(root.querySelector('[role="listbox"]')).toBeNull();

    // Open and dismiss via backdrop click
    trigger.click();
    fixture.detectChanges();
    const backdrop = root.querySelector('.fixed.inset-0');
    expect(backdrop).toBeInstanceOf(HTMLElement);
    if (backdrop instanceof HTMLElement) {
      backdrop.click();
    }
    fixture.detectChanges();
    expect(root.querySelector('[role="listbox"]')).toBeNull();
  });
});
