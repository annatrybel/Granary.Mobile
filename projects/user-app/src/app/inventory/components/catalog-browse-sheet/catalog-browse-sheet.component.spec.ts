import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CatalogProductDto, CategoryDto, provideTranslations, TranslationService } from '@granary/shared';
import { PantryService } from '../../services/pantry.service';
import { CatalogBrowseSheetComponent } from './catalog-browse-sheet.component';

describe('CatalogBrowseSheetComponent', () => {
  let addProductSpy: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    addProductSpy = vi.fn().mockResolvedValue(undefined);

    TestBed.configureTestingModule({
      imports: [CatalogBrowseSheetComponent],
      providers: [
        provideTranslations({
          pl: () => import('../../../i18n/pl.json'),
          en: () => import('../../../i18n/en.json'),
        }),
        {
          provide: PantryService,
          useValue: {
            categories: signal<CategoryDto[]>([]),
            loadCategories: vi.fn(),
            searchCatalog: vi.fn().mockReturnValue(of<CatalogProductDto[]>([])),
            addProduct: addProductSpy,
          },
        },
      ],
    });

    const translationService = TestBed.inject(TranslationService);
    await translationService.init();
    await translationService.setLanguage('pl', false);
  });

  it('adds catalog and custom products to preferredLocation when opened from Zamrażarka tab', async () => {
    const fixture = TestBed.createComponent(CatalogBrowseSheetComponent);
    fixture.componentRef.setInput('preferredLocation', 'Zamrażarka');
    fixture.detectChanges();

    await fixture.componentInstance.addProductToPantry({
      id: 'prod-1',
      name: 'Kurczak',
      categoryName: 'Mięso i Wędliny',
      defaultUnit: 'g',
    });

    expect(addProductSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        name: 'Kurczak',
        locationName: 'Zamrażarka',
      }),
    );

    fixture.componentInstance.searchQuery.set('Pierogi domowe');
    await fixture.componentInstance.addCustomProduct();

    expect(addProductSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        name: 'Pierogi domowe',
        locationName: 'Zamrażarka',
        isCustom: true,
      }),
    );
  });

  it('falls back to category-based location inference when preferredLocation is null', async () => {
    const fixture = TestBed.createComponent(CatalogBrowseSheetComponent);
    fixture.componentRef.setInput('preferredLocation', null);
    fixture.detectChanges();

    await fixture.componentInstance.addProductToPantry({
      id: 'prod-2',
      name: 'Mleko',
      categoryName: 'Nabiał',
      defaultUnit: 'l',
    });

    expect(addProductSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        name: 'Mleko',
        locationName: 'Lodówka',
      }),
    );
  });
});
