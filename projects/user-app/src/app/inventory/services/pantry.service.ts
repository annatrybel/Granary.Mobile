import { Injectable, inject, signal, effect, untracked } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Observable, firstValueFrom } from 'rxjs';
import { AppDatabase, ProductItem } from '../../core/db/app-database';
import { NetworkService } from '../../core/services/network.service';
import { SyncService } from '../../core/services/sync.service';
import { API_BASE_URL, AuthService, CatalogProductDto, CategoryDto, TranslationService } from '@granary/shared';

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

interface PantryItemApiDto {
  id: string;
  productId?: string | null;
  catalogProductId?: string | null;
  productName?: string;
  name?: string;
  isCustom?: boolean;
  categoryName?: string;
  categoryImageUrl?: string | null;
  storageLocation?: string;
  imageUrl?: string | null;
  customImageUrl?: string | null;
  quantity?: number;
  unit?: string;
  expirationDate?: string | null;
}

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable({
  providedIn: 'root'
})
export class PantryService {
  private readonly db = inject(AppDatabase);
  private readonly network = inject(NetworkService);
  private readonly sync = inject(SyncService);
  private readonly auth = inject(AuthService);
  private readonly http = inject(HttpClient);
  private readonly translationService = inject(TranslationService);
  private readonly apiBaseUrl = inject(API_BASE_URL);

  private readonly apiUrl = `${this.apiBaseUrl}/pantry/items`;
  private readonly _products = signal<ProductItem[]>([]);
  readonly products = this._products.asReadonly();
  readonly categories = signal<CategoryDto[]>([]);
  private readonly _isLocalDataLoaded = signal(false);
  readonly isLocalDataLoaded = this._isLocalDataLoaded.asReadonly();

  constructor() {
    if (this.auth.isAuthenticated()) {
      void this.loadInitialData();
    }

    let wasAuthenticated = this.auth.isAuthenticated();
    effect(() => {
      const authenticated = this.auth.isAuthenticated();
      untracked(() => {
        if (authenticated && !wasAuthenticated) {
          void this.loadInitialData();
        }
        wasAuthenticated = authenticated;
      });
    });

    let isFirst = true;
    effect(() => {
      this.translationService.currentLang();
      untracked(() => {
        if (isFirst) {
          isFirst = false;
          return;
        }
        if (this.network.isOnline() && this.auth.isAuthenticated()) {
          void this.loadInitialData();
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
        if (this.auth.isAuthenticated()) {
          void this.reloadFromDb();
        }
      });
    });
  }

  reset(): void {
    this._products.set([]);
    this.categories.set([]);
    this._isLocalDataLoaded.set(false);
  }

  private currentSessionId(): number {
    return this.auth.sessionId?.() ?? 0;
  }

  private isSessionActive(sessionId: number): boolean {
    return this.auth.isAuthenticated() && this.currentSessionId() === sessionId;
  }

  async loadInitialData(): Promise<void> {
    if (!this.auth.isAuthenticated()) return;
    const sessionId = this.currentSessionId();
    await this.reloadFromDb(sessionId);
    if (!this.isSessionActive(sessionId)) return;

    if (!this.network.isOnline()) return;

    await this.sync.flush();
    if (!this.isSessionActive(sessionId)) return;
    if (await this.db.pendingCount('product') > 0) return;

    this.http.get<PantryItemApiDto[]>(this.apiUrl).subscribe({
      next: async (serverItems) => {
        if (!Array.isArray(serverItems) || !this.isSessionActive(sessionId)) return;
        if (await this.db.pendingCount('product') > 0) return;

        const mapped = serverItems.map(item => this.mapServerItem(item));
        if (!this.isSessionActive(sessionId)) return;

        await this.db.transaction('rw', this.db.products, async () => {
          await this.db.products.clear();
          await this.db.products.bulkPut(mapped);
        });
        if (!this.isSessionActive(sessionId)) return;
        this._products.set(mapped.map(p => this.withFreshExpiry(p)));
      },
      error: (err) => console.error('Błąd pobierania ze spiżarni:', err)
    });
  }

  // Wyszukiwanie w katalogu na backendzie
  searchCatalog(query?: string, categoryId?: string, excludePantry = false): Observable<CatalogProductDto[]> {
    let params = new HttpParams();
    if (query?.trim()) params = params.set('query', query.trim());
    if (categoryId) params = params.set('categoryId', categoryId);
    if (excludePantry) params = params.set('excludePantry', 'true');

    return this.http.get<CatalogProductDto[]>(`${this.apiBaseUrl}/catalog-products`, { params });
  }

  async addProduct(product: Omit<ProductItem, 'id' | 'isSynced' | 'updatedAt'>): Promise<void> {
    const expiryDays = product.expiryDays ?? 7;
    const expirationDate = product.expirationDate ?? this.dateAfterDays(expiryDays);
    const storageLocation = this.toLocationEnum(product.locationName);

    const newProduct: ProductItem = {
      ...product,
      id: this.db.newId(),
      storageLocation,
      expiryDays,
      expirationDate,
      isSynced: false,
      updatedAt: Date.now()
    };

    await this.db.products.add(newProduct);
    this._products.update(items => [newProduct, ...items]);

    const backendDto: Record<string, unknown> = {
      location: storageLocation,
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

    this._products.update(items =>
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
    this._products.update(items => items.filter(p => p.id !== localId));

    await this.db.enqueue({ action: 'DELETE', entity: 'product', entityId: localId, payload: { id: localId } });
    void this.sync.flush();
  }

  async resolveProduct(id: string, status: 'consume' | 'waste'): Promise<void> {
    const localId = await this.db.resolveId(id);
    const localRow = await this.db.products.get(localId);
    const previousItems = this._products();
    const removedItem = previousItems.find(item => item.id === localId || item.id === id);
    const previousIndex = removedItem ? previousItems.indexOf(removedItem) : -1;

    this._products.update(items => items.filter(item => item.id !== localId && item.id !== id));

    const queueOfflineResolve = async () => {
      await this.db.products.delete(localId);
      await this.db.enqueue({
        action: 'RESOLVE',
        entity: 'product',
        entityId: localId,
        payload: { status }
      });
      void this.sync.flush();
    };

    if (!this.network.isOnline() || (localRow && !localRow.isSynced)) {
      await queueOfflineResolve();
      return;
    }

    try {
      await firstValueFrom(this.http.post<void>(`${this.apiUrl}/${encodeURIComponent(localId)}/${status}`, {}));
      await this.db.products.delete(localId);
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 0) {
        await queueOfflineResolve();
        return;
      }
      if (removedItem) {
        this._products.update(items => {
          if (items.some(product => product.id === removedItem.id)) return items;
          const restored = [...items];
          restored.splice(Math.max(0, Math.min(previousIndex, restored.length)), 0, removedItem);
          return restored;
        });
      }
      throw error;
    }
  }

  getZeroWasteStats(): Observable<ZeroWasteStats> {
    return this.http.get<ZeroWasteStats>(`${this.apiUrl}/stats`);
  }

  loadCategories(): void {
    this.http.get<CategoryDto[]>(`${this.apiBaseUrl}/catalog-products/categories`).subscribe({
      next: (cats) => this.categories.set(Array.isArray(cats) ? cats : []),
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

    return this.http.post<ScannedProductDto>(`${this.apiBaseUrl}/catalog-products/recognize-image`, formData);
  }

  private async reloadFromDb(sessionId = this.currentSessionId()): Promise<void> {
    const localItems = await this.db.products.toArray();
    if (!this.isSessionActive(sessionId)) return;
    this._products.set(localItems.map(p => this.withFreshExpiry(p)));
    this._isLocalDataLoaded.set(true);
  }

  private mapServerItem(item: PantryItemApiDto): ProductItem {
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
    return Math.round((expiry - today) / DAY_MS);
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
