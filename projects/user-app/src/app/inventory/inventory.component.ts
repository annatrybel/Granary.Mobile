import { Component, signal, computed, inject, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { PantryService } from './services/pantry.service';
import { ProductItem } from '../core/db/app-database';
import { APP_ICONS, ConfirmModalComponent, TranslatePipe } from '@granary/shared';

import { InventoryCardComponent } from './components/inventory-card/inventory-card.component';
import { InventoryRecipeBarComponent } from './components/inventory-recipe-bar/inventory-recipe-bar.component';
import {
  ProductDetailSheetComponent,
  ProductDetailSheetSavePayload
} from './components/product-detail-sheet/product-detail-sheet.component';
import { CatalogBrowseSheetComponent } from './components/catalog-browse-sheet/catalog-browse-sheet.component';

@Component({
  selector: 'app-inventory',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ConfirmModalComponent,
    InventoryCardComponent,
    InventoryRecipeBarComponent,
    ProductDetailSheetComponent,
    CatalogBrowseSheetComponent,
    TranslatePipe,
    APP_ICONS,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './inventory.component.html'
})
export class InventoryComponent {
  private readonly router = inject(Router);
  protected readonly pantryService = inject(PantryService);

  readonly searchQuery = signal<string>('');
  readonly selectedLocation = signal<string>('all');
  readonly selectedIds = signal<Set<string>>(new Set());

  readonly isCatalogSheetOpen = signal<boolean>(false);

  readonly locationFilters = [
    { key: 'all', label: 'Wszystko' },
    { key: 'Lodówka', label: 'Lodówka' },
    { key: 'Zamrażarka', label: 'Zamrażarka' },
    { key: 'Spiżarnia', label: 'Spiżarnia' }
  ];

  readonly productToDelete = signal<ProductItem | null>(null);
  readonly activeProductForDetails = signal<ProductItem | null>(null);

  readonly products = this.pantryService.products;

  readonly filteredItems = computed(() => {
    const loc = this.selectedLocation();
    const query = this.searchQuery().trim().toLowerCase();
    let items = this.products();

    if (loc !== 'all') {
      items = items.filter(item => item.locationName === loc);
    }

    if (query) {
      items = items.filter(p => p.name.toLowerCase().includes(query));
    }

    return items;
  });

  readonly selectedCount = computed(() => this.selectedIds().size);

  readonly selectedNames = computed(() => {
    const ids = this.selectedIds();
    return this.products()
      .filter(item => ids.has(item.id))
      .map(item => item.name)
      .join(', ');
  });

  setLocation(key: string): void {
    this.selectedLocation.update(current => current === key && key !== 'all' ? 'all' : key);
  }

  isSelected(id: string): boolean {
    return this.selectedIds().has(id);
  }

  toggleSelect(id: string, event?: Event): void {
    event?.stopPropagation();
    event?.preventDefault();
    this.selectedIds.update(ids => {
      const next = new Set(ids);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  openDetails(item: ProductItem): void {
    this.activeProductForDetails.set(item);
  }

  closeDetails(): void {
    this.activeProductForDetails.set(null);
  }

  onSaveProductDetails(payload: ProductDetailSheetSavePayload): void {
    const item = this.activeProductForDetails();
    if (!item) return;

    void this.pantryService.updateProduct(item.id, payload).catch(error => {
      console.error('Nie udało się zaktualizować produktu:', error);
      alert('Nie udało się zaktualizować produktu. Spróbuj ponownie.');
    });
    this.closeDetails();
  }

  resolveItem(item: ProductItem, status: 'consume' | 'waste'): void {
    const previousItems = this.products();
    const previousIndex = previousItems.findIndex(product => product.id === item.id);
    this.products.update(items => items.filter(product => product.id !== item.id));

    void this.pantryService.resolveProduct(item.id, status).catch(error => {
      this.products.update(items => {
        if (items.some(product => product.id === item.id)) return items;
        const restoredItems = [...items];
        restoredItems.splice(Math.max(0, Math.min(previousIndex, restoredItems.length)), 0, item);
        return restoredItems;
      });
      console.error(`Nie udało się ${status === 'consume' ? 'zużyć' : 'wyrzucić'} produktu:`, error);
      alert('Nie udało się zaktualizować produktu. Spróbuj ponownie.');
    });
  }

  deleteProductFromDetails(item: ProductItem): void {
    this.productToDelete.set(item);
  }

  askRemoveItem(item: ProductItem, event?: Event): void {
    event?.stopPropagation();
    event?.preventDefault();
    this.productToDelete.set(item);
  }

  cancelDelete(): void {
    this.productToDelete.set(null);
  }

  confirmDelete(): void {
    const item = this.productToDelete();
    if (item) {
      void this.pantryService.deleteProduct(item.id).then(() => {
        this.closeDetails(); 
      }).catch(error => {
        console.error('Nie udało się usunąć produktu:', error);
        alert('Nie udało się usunąć produktu. Spróbuj ponownie.');
      });

      this.selectedIds.update(ids => {
        const copy = new Set(ids);
        copy.delete(item.id);
        return copy;
      });

      this.productToDelete.set(null);
    }
  }

  generateRecipe(): void {
    const selected = this.products().filter(item => this.selectedIds().has(item.id));
    const targetProductIds = selected
      .map(item => (item as any).productId || (item as any).catalogProductId || item.id)
      .filter(id => !!id);

    if (targetProductIds.length === 0) return;

    this.router.navigate(['/przepisy'], {
      queryParams: { items: targetProductIds.join(',') }
    });
  }
}