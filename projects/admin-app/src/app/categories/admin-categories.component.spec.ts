import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { provideTranslations, TranslationService } from '@granary/shared';
import plTranslations from '../i18n/pl.json';
import enTranslations from '../i18n/en.json';
import { AdminCategoriesComponent } from './admin-categories.component';

describe('AdminCategoriesComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [AdminCategoriesComponent],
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
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('renders Add Category button, Delete action per row, search bar, and pagination controls', () => {
    const fixture = TestBed.createComponent(AdminCategoriesComponent);
    fixture.detectChanges();

    const req = httpMock.expectOne(r => r.url === '/api/admin/categories');
    expect(req.request.params.get('page')).toBe('1');
    req.flush({
      items: [
        {
          id: 'cat-1',
          name: 'Nabiał',
          localizedName: 'Nabiał',
          displayOrder: 1,
          imageUrl: null,
          isPantryStaple: false,
          translations: { en: 'Dairy' },
        },
      ],
      totalCount: 15,
      page: 1,
      pageSize: 10,
      hasMore: true,
    });
    fixture.detectChanges();

    const root = fixture.nativeElement as HTMLElement;
    const allButtons = Array.from(root.querySelectorAll('button'));

    const addButton = allButtons.find(b =>
      /dodaj kategorię|add category/i.test(b.textContent ?? ''),
    );
    expect(addButton).toBeDefined();

    const row = root.querySelector('tbody tr') as HTMLElement;
    const rowButtons = Array.from(row.querySelectorAll('button'));
    const deleteButton = rowButtons.find(b =>
      /usuń|delete/i.test(`${b.getAttribute('title') ?? ''} ${b.getAttribute('aria-label') ?? ''} ${b.textContent ?? ''}`),
    );
    expect(deleteButton).toBeDefined();

    const hasSearch = root.querySelector('app-admin-search-bar') !== null || root.querySelector('input[type="search"]') !== null;
    expect(hasSearch).toBe(true);

    const prevButton = allButtons.find(b => /poprzednia|previous/i.test(b.getAttribute('aria-label') ?? ''));
    const nextButton = allButtons.find(b => /następna|next/i.test(b.getAttribute('aria-label') ?? ''));
    expect(prevButton).toBeDefined();
    expect(nextButton).toBeDefined();
    expect(nextButton?.disabled).toBe(false);
  });
});
