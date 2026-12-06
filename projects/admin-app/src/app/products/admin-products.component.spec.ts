import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { provideTranslations, TranslationService } from '@granary/shared';
import { AdminProductsComponent } from './admin-products.component';

describe('AdminProductsComponent', () => {
  let httpMock: HttpTestingController;
  let translationService: TranslationService;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [AdminProductsComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslations({
          pl: () => import('../i18n/pl.json'),
          en: () => import('../i18n/en.json'),
        }),
      ],
    });

    translationService = TestBed.inject(TranslationService);
    await translationService.init();
    await translationService.setLanguage('en', false);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('displays English translated product and category names when currentLang is "en" and reloads on language switch', async () => {
    const fixture = TestBed.createComponent(AdminProductsComponent);
    fixture.detectChanges();

    httpMock.expectOne('/api/catalog-products/categories').flush([
      { id: 'cat-1', name: 'Dairy' },
    ]);
    httpMock.expectOne(req => req.url === '/api/admin/catalog-products').flush({
      items: [
        {
          id: 'prod-1',
          name: 'Twaróg',
          localizedName: 'Cottage Cheese',
          categoryId: 'cat-1',
          categoryName: 'Nabiał',
          localizedCategoryName: 'Dairy',
          defaultUnit: 'pcs',
          defaultShelfLifeDays: 7,
          createdByUserId: null,
          translations: { en: 'Cottage Cheese' },
        },
      ],
      totalCount: 1,
      customProductsCount: 0,
    });
    fixture.detectChanges();

    const tableText = (fixture.nativeElement as HTMLElement).querySelector('tbody')?.textContent ?? '';
    expect(tableText).toContain('Cottage Cheese');
    expect(tableText).toContain('Dairy');
    expect(tableText).not.toContain('Nabiał');

    // Switching language should reactively reload products and categories
    await translationService.setLanguage('pl', false);
    TestBed.flushEffects();
    fixture.detectChanges();

    const catReload = httpMock.match('/api/catalog-products/categories');
    const prodReload = httpMock.match(req => req.url === '/api/admin/catalog-products');
    expect(catReload.length).toBeGreaterThan(0);
    expect(prodReload.length).toBeGreaterThan(0);
    catReload.forEach(r => r.flush([{ id: 'cat-1', name: 'Nabiał' }]));
    prodReload.forEach(r => r.flush({ items: [], totalCount: 0, customProductsCount: 0 }));
  });

  it('replaces direct Edit action with Promote-to-official action for custom user products', () => {
    const fixture = TestBed.createComponent(AdminProductsComponent);
    fixture.detectChanges();

    httpMock.expectOne('/api/catalog-products/categories').flush([{ id: 'cat-1', name: 'Dairy' }]);
    httpMock.expectOne(req => req.url === '/api/admin/catalog-products').flush({
      items: [
        {
          id: 'prod-custom',
          name: 'Domowy kefir',
          categoryId: 'cat-1',
          categoryName: 'Dairy',
          defaultUnit: 'l',
          defaultShelfLifeDays: 5,
          createdByUserId: 'user-123',
          translations: {},
        },
      ],
      totalCount: 1,
      customProductsCount: 1,
    });
    fixture.detectChanges();

    const row = (fixture.nativeElement as HTMLElement).querySelector('tbody tr') as HTMLElement;
    const buttons = Array.from(row.querySelectorAll('button'));
    const editBtn = buttons.find(b =>
      /edit|edytuj/i.test(`${b.getAttribute('title') ?? ''} ${b.getAttribute('aria-label') ?? ''} ${b.textContent ?? ''}`),
    );
    const promoteBtn = buttons.find(b =>
      /promote|official|oficjaln|przekształć/i.test(
        `${b.getAttribute('title') ?? ''} ${b.getAttribute('aria-label') ?? ''} ${b.textContent ?? ''}`,
      ),
    );

    expect(editBtn).toBeUndefined();
    expect(promoteBtn).toBeDefined();
  });
});
