import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { provideTranslations, ShoppingListItem, TranslationService } from '@granary/shared';
import plTranslations from '../../../i18n/pl.json';
import enTranslations from '../../../i18n/en.json';
import { ShoppingItemCardComponent } from './shopping-item-card.component';

function makeItem(overrides: Partial<ShoppingListItem> = {}): ShoppingListItem {
  return {
    id: 'item-1',
    productId: 'prod-1',
    name: 'Mąka pszenna',
    categoryName: 'Produkty sypkie',
    quantity: 1,
    unit: 'kg',
    isChecked: false,
    ...overrides,
  };
}

describe('ShoppingItemCardComponent', () => {
  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [ShoppingItemCardComponent],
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

  it('keeps "kg" selected on initial render (including after sync remount) instead of resetting to first option "g"', async () => {
    const fixture = TestBed.createComponent(ShoppingItemCardComponent);
    fixture.componentRef.setInput('item', makeItem({ quantity: 1, unit: 'kg' }));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const select = (fixture.nativeElement as HTMLElement).querySelector('select');
    expect(select).toBeInstanceOf(HTMLSelectElement);
    expect((select as HTMLSelectElement).value).toBe('kg');
  });

  it('emits converted quantity and updated unit when switching from g to kg and back to g', async () => {
    const fixture = TestBed.createComponent(ShoppingItemCardComponent);
    fixture.componentRef.setInput('item', makeItem({ quantity: 500, unit: 'g' }));
    fixture.detectChanges();
    await fixture.whenStable();

    const emitted: Array<{ quantity: number; unit: string }> = [];
    fixture.componentInstance.quantityChange.subscribe(v => emitted.push(v));

    const select = (fixture.nativeElement as HTMLElement).querySelector('select') as HTMLSelectElement;
    select.value = 'kg';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(emitted[0]).toEqual({ quantity: 0.5, unit: 'kg' });

    // Parent updates item input (including simulated serverId remount)
    fixture.componentRef.setInput('item', makeItem({ id: 'server-id-1', quantity: 0.5, unit: 'kg' }));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(select.value).toBe('kg');

    select.value = 'g';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(emitted[1]).toEqual({ quantity: 500, unit: 'g' });
  });
});
