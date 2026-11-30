import { Injectable, inject, signal, effect, untracked } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, firstValueFrom } from 'rxjs';
import { map } from 'rxjs/operators';
import { AppDatabase, ProductItem } from '../../core/db/app-database';
import { NetworkService } from '../../core/services/network.service';
import { SyncService } from '../../core/services/sync.service';
import { API_BASE_URL, CatalogProductDto, CategoryDto, TranslationService } from '@granary/shared';

export interface ScannedProductDto {
  matchedProductId?: string | null;
  categoryId?: string | null;
  name: string;
  categoryName: string;
  defaultUnit: string;
  estimatedExpiryDays: number;
  suggestedLocation: string;
  imageUrl?: string;
}

export interface ZeroWasteStats {
  consumedCount: number;
  wastedCount: number;
  percentage: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable({
  providedIn: 'root'
})
export class PantryService {
  private readonly db = inject(AppDatabase);
  private readonly network = inject(NetworkService);
  private readonly sync = inject(SyncService);
  private readonly http = inject(HttpClient);
  private readonly translationService = inject(TranslationService);
  private readonly apiBaseUrl = inject(API_BASE_URL);

  private readonly apiUrl = `${this.apiBaseUrl}/pantry/items`;
  readonly products = signal<ProductItem[]>([]);
  readonly categories = signal<CategoryDto[]>([]);
  readonly isLocalDataLoaded = signal(false);

  constructor() {
    this.loadInitialData();

    let isFirst = true;
    effect(() => {
      this.translationService.currentLang();
      untracked(() => {
        if (isFirst) {
          isFirst = false;
          return;
        }
        if (this.network.isOnline()) {
          this.loadInitialData();
          this.loadCategories();
        }
      });
    });

    let isFirstSync = true;
    effect(() => {
      this.sync.syncVersion();
      untracked(() => {
        if (isFirstSync) {
          isFirstSync = false;
          return;
        }
        void this.reloadFromDb();
      });
    });
  }

  async loadInitialData(): Promise<void> {
    await this.reloadFromDb();

    if (!this.network.isOnline()) return;

    await this.sync.flush();
    if (await this.db.pendingCount('product') > 0) return;

    this.http.get<any[]>(this.apiUrl).subscribe({
      next: async (serverItems) => {
        if (!Array.isArray(serverItems)) return;
        if (await this.db.pendingCount('product') > 0) return;

        const mapped = serverItems.map(item => this.mapServerItem(item));
        await this.db.transaction('rw', this.db.products, async () => {
          await this.db.products.clear();
          await this.db.products.bulkPut(mapped);
        });
        this.products.set(mapped.map(p => this.withFreshExpiry(p)));
      },
      error: (err) => console.error('Błąd pobierania ze spiżarni:', err)
    });
  }

  // Wyszukiwanie w katalogu na backendzie
  searchCatalog(query?: string, categoryId?: string): Observable<CatalogProductDto[]> {
    let params = new HttpParams();
    if (query?.trim()) params = params.set('query', query.trim());
    if (categoryId) params = params.set('categoryId', categoryId);

    return this.http.get<any>(`${this.apiBaseUrl}/catalog-products`, { params }).pipe(
      map((res: any) => {
        const raw = res?.data ?? res?.result ?? res;
        return Array.isArray(raw) ? (raw as CatalogProductDto[]) : [];
      })
    );
  }

  async addProduct(product: Omit<ProductItem, 'id' | 'isSynced' | 'updatedAt'>): Promise<void> {
    const expiryDays = product.expiryDays ?? 7;
    const expirationDate = product.expirationDate ?? this.dateAfterDays(expiryDays);

    const newProduct: ProductItem = {
      ...product,
      id: this.db.newId(),
      expiryDays,
      expirationDate,
      isSynced: false,
      updatedAt: Date.now()
    };

    await this.db.products.add(newProduct);
    this.products.update(items => [newProduct, ...items]);

    const backendDto: Record<string, unknown> = {
      location: this.toLocationEnum(newProduct.locationName),
      quantity: newProduct.quantity || 1,
      unit: newProduct.unit || 'szt.',
      expirationDate,
      customImageUrl: newProduct.imageUrl,
      imageUrl: newProduct.imageUrl
    };

    if (newProduct.catalogProductId) {
      backendDto['productId'] = newProduct.catalogProductId;
    } else {
      backendDto['customProductName'] = newProduct.name;
      if (newProduct.categoryId) {
        backendDto['customCategoryId'] = newProduct.categoryId;
      }
    }

    await this.db.enqueue({ action: 'CREATE', entity: 'product', entityId: newProduct.id, payload: backendDto });
    void this.sync.flush();
  }

  async updateProduct(
    id: string,
    updates: {
      locationName: string;
      quantity: number;
      unit: string;
      expirationDate: string;
      customProductName?: string;
      customImageUrl?: string | null;
      categoryId?: string;
      categoryName?: string;
      categoryImageUrl?: string | null;
    }
  ): Promise<void> {
    const localId = await this.db.resolveId(id);
    const locEnum = this.toLocationEnum(updates.locationName);

    const localUpdates: Partial<ProductItem> = {
      locationName: updates.locationName,
      storageLocation: locEnum,
      category: updates.locationName.toLowerCase(),
      quantity: updates.quantity,
      unit: updates.unit,
      expirationDate: updates.expirationDate,
      expiryDays: this.daysUntil(updates.expirationDate),
      isSynced: false,
      updatedAt: Date.now()
    };

    const trimmedCustomName = updates.customProductName?.trim();
    if (trimmedCustomName) {
      localUpdates.name = trimmedCustomName;
    }
    if (updates.customImageUrl !== undefined) {
      localUpdates.imageUrl = updates.customImageUrl;
    }
    if (updates.categoryName) {
      localUpdates.categoryName = updates.categoryName;
    }
    if (updates.categoryId) {
      localUpdates.categoryId = updates.categoryId;
    }
    if (updates.categoryImageUrl !== undefined) {
      localUpdates.categoryImageUrl = updates.categoryImageUrl;
    }

    const existingRow = await this.db.products.get(localId);
    const sharedCustomCatalogId = trimmedCustomName && existingRow?.isCustom
      ? existingRow.catalogProductId
      : null;

    await this.db.products.update(localId, localUpdates);
    if (sharedCustomCatalogId) {
      const siblingIds = await this.db.products
        .filter(p => p.id !== localId && p.catalogProductId === sharedCustomCatalogId)
        .primaryKeys();
      for (const siblingId of siblingIds) {
        await this.db.products.update(siblingId, { name: trimmedCustomName, updatedAt: localUpdates.updatedAt });
      }
    }

    this.products.update(items =>
      items.map(p => {
        if (p.id === localId) return { ...p, ...localUpdates };
        if (sharedCustomCatalogId && p.catalogProductId === sharedCustomCatalogId) {
          return { ...p, name: trimmedCustomName! };
        }
        return p;
      })
    );

    await this.db.enqueue({
      action: 'UPDATE',
      entity: 'product',
      entityId: localId,
      payload: {
        location: locEnum,
        quantity: updates.quantity,
        unit: updates.unit,
        expirationDate: updates.expirationDate,
        customProductName: trimmedCustomName || undefined,
        customImageUrl: updates.customImageUrl,
        customCategoryId: updates.categoryId
      }
    });
    void this.sync.flush();
  }

  async deleteProduct(id: string): Promise<void> {
    const localId = await this.db.resolveId(id);

    await this.db.products.delete(localId);
    this.products.update(items => items.filter(p => p.id !== localId));

    await this.db.enqueue({ action: 'DELETE', entity: 'product', entityId: localId, payload: { id: localId } });
    void this.sync.flush();
  }

  async resolveProduct(id: string, status: 'consume' | 'waste'): Promise<void> {
    await firstValueFrom(this.http.post<void>(`${this.apiUrl}/${encodeURIComponent(id)}/${status}`, {}));

    const localId = await this.db.resolveId(id);
    await this.db.products.delete(localId);
    this.products.update(items => items.filter(item => item.id !== localId));
  }

  getZeroWasteStats(): Observable<ZeroWasteStats> {
    return this.http.get<any>(`${this.apiUrl}/stats`).pipe(
      map(response => response?.data ?? response?.result ?? response)
    );
  }

  loadCategories(): void {
    this.http.get<any>(`${this.apiBaseUrl}/catalog-products/categories`).pipe(
      map((res: any): CategoryDto[] => {
        const raw = res?.data ?? res?.result ?? res;
        return Array.isArray(raw) ? raw : [];
      })
    ).subscribe({
      next: (cats) => this.categories.set(cats),
      error: (err) => console.error('Błąd pobierania kategorii z katalogu:', err)
    });
  }

  generateProductImage(name: string): Observable<string> {
    return this.http.post<string>(
      `${this.apiBaseUrl}/pantry/items/generate-product-image`,
      { name }
    );
  }

  recognizeProductFromImage(file: File): Observable<ScannedProductDto> {
    const formData = new FormData();
    formData.append('image', file);

    return this.http.post<any>(`${this.apiBaseUrl}/catalog-products/recognize-image`, formData).pipe(
      map(res => res?.data ?? res)
    );
  }

  private async reloadFromDb(): Promise<void> {
    const localItems = await this.db.products.toArray();
    this.products.set(localItems.map(p => this.withFreshExpiry(p)));
    this.isLocalDataLoaded.set(true);
  }

  private mapServerItem(item: any): ProductItem {
    const catalogProductId = item.catalogProductId ?? item.productId ?? null;
    const locStr = (item.storageLocation || '').toString().toLowerCase();
    let polishLoc = 'Lodówka';
    let cat = 'lodowka';

    if (locStr.includes('freezer') || locStr.includes('zamraż')) {
      polishLoc = 'Zamrażarka';
      cat = 'zamrazarka';
    } else if (locStr.includes('pantry') || locStr.includes('spiż')) {
      polishLoc = 'Spiżarnia';
      cat = 'spizarnia';
    }

    const expirationDate: string | undefined = item.expirationDate
      ? String(item.expirationDate).slice(0, 10)
      : undefined;

    return {
      id: item.id,
      catalogProductId,
      isCustom: item.isCustom === true,
      name: item.productName || item.name || 'Produkt',
      category: cat,
      categoryName: item.categoryName || 'Inne',
      categoryImageUrl: item.categoryImageUrl ?? null,
      locationName: polishLoc,
      storageLocation: item.storageLocation,
      imageUrl: item.imageUrl ?? item.customImageUrl ?? null,
      quantity: item.quantity || 1,
      unit: item.unit || 'szt.',
      expirationDate,
      expiryDays: expirationDate ? this.daysUntil(expirationDate) : 7,
      isSynced: true,
      updatedAt: Date.now()
    };
  }

  private withFreshExpiry(product: ProductItem): ProductItem {
    return product.expirationDate
      ? { ...product, expiryDays: this.daysUntil(product.expirationDate) }
      : product;
  }

  private daysUntil(isoDate: string): number {
    const [year, month, day] = isoDate.slice(0, 10).split('-').map(Number);
    const expiry = new Date(year, month - 1, day).getTime();
    const today = new Date().setHours(0, 0, 0, 0);
    return Math.max(0, Math.round((expiry - today) / DAY_MS));
  }

  private dateAfterDays(days: number): string {
    const date = new Date(Date.now() + days * DAY_MS);
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${date.getFullYear()}-${month}-${day}`;
  }

  private toLocationEnum(locationName?: string): 'Fridge' | 'Pantry' | 'Freezer' {
    if (locationName === 'Zamrażarka') return 'Freezer';
    if (locationName === 'Spiżarnia') return 'Pantry';
    return 'Fridge';
  }
}
