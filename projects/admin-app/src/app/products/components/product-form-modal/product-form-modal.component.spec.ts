import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { CANONICAL_UNITS, provideTranslations, TranslationService } from '@granary/shared';
import plTranslations from '../../../i18n/pl.json';
import enTranslations from '../../../i18n/en.json';
import { ProductFormModalComponent } from './product-form-modal.component';

describe('ProductFormModalComponent', () => {
  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [ProductFormModalComponent],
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
    await translationService.setLanguage('en', false);
  });

  it('renders defaultUnit as a <select> dropdown with CANONICAL_UNITS instead of a free-text <input>', () => {
    const fixture = TestBed.createComponent(ProductFormModalComponent);
    fixture.componentRef.setInput('categories', [{ id: 'cat-1', name: 'Dairy' }]);
    fixture.detectChanges();

    const unitControl = (fixture.nativeElement as HTMLElement).querySelector('#product-unit');
    expect(unitControl).toBeInstanceOf(HTMLSelectElement);

    const optionValues = Array.from((unitControl as HTMLSelectElement).options).map(o => o.value);
    for (const unit of CANONICAL_UNITS) {
      expect(optionValues).toContain(unit);
    }
  });

  it('normalizes legacy Polish unit "szt." to canonical "pcs" when editing an existing product', () => {
    const fixture = TestBed.createComponent(ProductFormModalComponent);
    fixture.componentRef.setInput('categories', [{ id: 'cat-1', name: 'Dairy' }]);
    fixture.componentRef.setInput('product', {
      id: 'prod-1',
      name: 'Jajka',
      categoryId: 'cat-1',
      categoryName: 'Dairy',
      defaultUnit: 'szt.',
      defaultShelfLifeDays: 14,
      createdByUserId: null,
      translations: { en: 'Eggs' },
    });
    fixture.detectChanges();

    const unitSelect = (fixture.nativeElement as HTMLElement).querySelector('#product-unit') as HTMLSelectElement;
    expect(unitSelect).toBeInstanceOf(HTMLSelectElement);
    expect(unitSelect.value).toBe('pcs');
  });
});
