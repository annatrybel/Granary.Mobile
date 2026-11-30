import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { API_BASE_URL, AuthService, ShoppingListDto } from '@granary/shared';
import { AppDatabase, SyncTask } from '../db/app-database';
import { NetworkService } from './network.service';

type TaskOutcome = 'done' | 'drop' | 'stop';

interface ServerEntity {
  id?: string;
  recipeId?: string;
  productId?: string;
  productName?: string;
  name?: string;
  storageLocation?: string;
  isCustom?: boolean;
  quantity?: number;
  imageUrl?: string | null;
}

interface LocalBulkShoppingItem {
  localId: string;
  productId?: string | null;
  name: string;
}

interface BulkAddTaskPayload {
  items: unknown[];
  localItems?: LocalBulkShoppingItem[];
}

interface LocalTransferredProduct {
  localId: string;
  catalogProductId?: string | null;
  name: string;
  storageLocation: string;
}

interface BulkTransferTaskPayload {
  itemIds: string[];
  destinationLocation?: string;
  defaultExpirationDate?: string | null;
  localProducts?: LocalTransferredProduct[];
}

type StorageLocationEnum = 'Fridge' | 'Pantry' | 'Freezer';

const MAX_RETRIES = 5;

/**
 * Wysyła na serwer zadania zapisane lokalnie (kolejka `syncQueue`) w kolejności ich utworzenia.
 * Po wykonaniu zadania `CREATE` podmienia lokalne ID encji na ID nadane przez serwer.
 */
@Injectable({ providedIn: 'root' })
export class SyncService {
  private readonly network = inject(NetworkService);
  private readonly auth = inject(AuthService);
  private readonly db = inject(AppDatabase);
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);

  private readonly pantryUrl = `${this.apiBaseUrl}/pantry/items`;
  private readonly shoppingUrl = `${this.apiBaseUrl}/shopping-lists`;
  private readonly recipesUrl = `${this.apiBaseUrl}/recipes`;

  private currentRun: Promise<void> | null = null;
  private rerunRequested = false;

  readonly isSyncing = signal(false);
  readonly pendingCount = signal(0);
  /** Zwiększa się po każdej synchronizacji, która zmieniła dane lokalne (np. ID encji). */
  readonly syncVersion = signal(0);

  constructor() {
    void this.refreshPendingCount();

    effect(() => {
      const canSync = this.network.isOnline() && this.auth.isAuthenticated();
      if (canSync) {
        untracked(() => void this.flush());
      }
    });
  }

  /** Resetuje stan w pamięci przy wylogowaniu. */
  reset(): void {
    this.pendingCount.set(0);
  }

  /** Opróżnia kolejkę. Zwrócona obietnica kończy się, gdy kolejka jest pusta albo nie da się jej dalej wysłać. */
  flush(): Promise<void> {
    if (this.currentRun) {
      this.rerunRequested = true;
      return this.currentRun;
    }
    if (!this.network.isOnline() || !this.auth.isAuthenticated()) return Promise.resolve();

    this.currentRun = this.runFlush().finally(() => (this.currentRun = null));
    return this.currentRun;
  }

  private currentSessionId(): number {
    return this.auth.sessionId?.() ?? 0;
  }

  private isSessionActive(sessionId: number): boolean {
    return this.auth.isAuthenticated() && this.currentSessionId() === sessionId;
  }

  private async runFlush(): Promise<void> {
    const sessionId = this.currentSessionId();
    this.isSyncing.set(true);
    let processed = 0;

    try {
      let stopped = false;
      do {
        this.rerunRequested = false;
        const result = await this.drainQueue(sessionId);
        processed += result.processed;
        stopped = result.stopped;
      } while (this.rerunRequested && !stopped && this.isSessionActive(sessionId));
    } finally {
      this.isSyncing.set(false);
      if (this.isSessionActive(sessionId)) {
        await this.refreshPendingCount();
        if (processed > 0) {
          this.syncVersion.update(v => v + 1);
        }
      } else if (!this.auth.isAuthenticated()) {
        this.pendingCount.set(0);
      }
    }
  }

  private async refreshPendingCount(): Promise<void> {
    this.pendingCount.set(await this.db.pendingCount());
  }

  private async drainQueue(sessionId: number): Promise<{ processed: number; stopped: boolean }> {
    let processed = 0;

    while (this.network.isOnline() && this.isSessionActive(sessionId)) {
      const task = await this.db.syncQueue.orderBy('id').first();
      if (!task?.id) break;

      const outcome = await this.runTask(task, sessionId);
      if (outcome === 'stop' || !this.isSessionActive(sessionId)) {
        return { processed, stopped: true };
      }

      await this.db.syncQueue.delete(task.id);
      processed++;
      this.pendingCount.set(await this.db.pendingCount());
    }

    return { processed, stopped: false };
  }

  private async runTask(task: SyncTask, sessionId: number): Promise<TaskOutcome> {
    try {
      await this.execute(task, sessionId);
      return 'done';
    } catch (error) {
      return this.handleError(task, error, sessionId);
    }
  }

  private async handleError(task: SyncTask, error: unknown, sessionId: number): Promise<TaskOutcome> {
    if (!this.isSessionActive(sessionId)) return 'stop';

    if (!(error instanceof HttpErrorResponse)) {
      console.error('Nieoczekiwany błąd synchronizacji, zadanie pominięte:', task, error);
      return 'drop';
    }

    if ((task.action === 'DELETE' || task.action === 'RESOLVE') && error.status === 404) return 'done';

    const isTemporary = [0, 401, 408, 429].includes(error.status);
    if (isTemporary) return 'stop';

    if (error.status >= 500) {
      const retryCount = (task.retryCount ?? 0) + 1;
      if (retryCount < MAX_RETRIES) {
        if (!this.isSessionActive(sessionId)) return 'stop';
        await this.db.syncQueue.update(task.id!, { retryCount, lastError: error.message });
        return 'stop';
      }
    }

    console.error('Serwer odrzucił zadanie synchronizacji, zadanie pominięte:', task, error);
    return 'drop';
  }

  private async execute(task: SyncTask, sessionId: number): Promise<void> {
    switch (task.entity) {
      case 'product':
        return this.executeProduct(task, sessionId);
      case 'shoppingList':
        return this.executeShoppingList(task, sessionId);
      case 'shoppingItem':
        return this.executeShoppingItem(task, sessionId);
      case 'recipe':
        return this.executeRecipe(task, sessionId);
    }
  }

  private async executeProduct(task: SyncTask, sessionId: number): Promise<void> {
    const id = task.entityId ?? (task.payload as { id?: string })?.id;

    switch (task.action) {
      case 'CREATE': {
        const server = await this.post<ServerEntity>(this.pantryUrl, task.payload);
        if (!this.isSessionActive(sessionId)) return;
        await this.replaceProductId(id, server);
        return;
      }
      case 'UPDATE': {
        const server = await this.send<ServerEntity>('put', `${this.pantryUrl}/${id}`, task.payload);
        if (!this.isSessionActive(sessionId)) return;
        if (id) {
          const updatedRow = await this.db.products.get(id);
          const mergedLocation = this.normalizeStorageLocation(
            server?.storageLocation ?? updatedRow?.storageLocation,
            updatedRow?.locationName
          );
          await this.db.transaction('rw', this.db.products, async () => {
            await this.db.products.update(id, {
              isSynced: true,
              ...(server?.quantity !== undefined ? { quantity: server.quantity } : {}),
              ...(mergedLocation
                ? {
                    storageLocation: server?.storageLocation ?? mergedLocation,
                    locationName: this.toPolishLocationName(mergedLocation)
                  }
                : {}),
              ...(server && 'imageUrl' in server ? { imageUrl: server.imageUrl } : {})
            });

            // Backend scala pozycje o tym samym ProductId w tej samej lokalizacji — usuwamy lokalny duplikat.
            const mergedProductId = server?.productId ?? updatedRow?.catalogProductId;
            if (mergedProductId && mergedLocation) {
              const duplicates = await this.db.products
                .filter(p =>
                  p.id !== id &&
                  p.catalogProductId === mergedProductId &&
                  this.normalizeStorageLocation(p.storageLocation, p.locationName) === mergedLocation
                )
                .primaryKeys();
              if (duplicates.length > 0) {
                await this.db.products.bulkDelete(duplicates);
              }
            }
          });
        }
        return;
      }
      case 'DELETE':
        await firstValueFrom(this.http.delete(`${this.pantryUrl}/${id}`));
        return;
      case 'RESOLVE': {
        const status = (task.payload as { status?: 'consume' | 'waste' })?.status;
        if (id && status) {
          await this.post(`${this.pantryUrl}/${encodeURIComponent(id)}/${status}`, {});
        }
        return;
      }
    }
  }

  private async executeShoppingList(task: SyncTask, sessionId: number): Promise<void> {
    switch (task.action) {
      case 'CREATE': {
        const server = await this.post<ServerEntity>(this.shoppingUrl, task.payload);
        if (!this.isSessionActive(sessionId)) return;
        const localId = task.entityId;
        const serverId = server?.id;
        if (!localId) return;

        if (serverId && serverId !== localId) {
          const row = await this.db.shoppingLists.get(localId);
          if (row) {
            await this.db.transaction('rw', this.db.shoppingLists, async () => {
              await this.db.shoppingLists.delete(localId);
              await this.db.shoppingLists.put({ ...row, id: serverId, isSynced: true });
            });
          }
          await this.db.registerIdMapping('shoppingList', localId, serverId);
        } else {
          const row = await this.db.shoppingLists.get(localId);
          if (row) {
            await this.db.shoppingLists.update(localId, { isSynced: true });
          }
        }
        return;
      }
      case 'DELETE':
        await firstValueFrom(this.http.delete(`${this.shoppingUrl}/${task.entityId}`));
        return;
    }
  }

  private async executeShoppingItem(task: SyncTask, sessionId: number): Promise<void> {
    const itemsUrl = `${this.shoppingUrl}/${task.parentId}/items`;

    switch (task.action) {
      case 'CREATE': {
        const server = await this.post<ServerEntity>(itemsUrl, task.payload);
        if (!this.isSessionActive(sessionId)) return;
        const localId = task.entityId;
        const serverId = server?.id;
        if (!localId || !serverId || !task.parentId) return;

        await this.db.shoppingLists
          .where('id')
          .equals(task.parentId)
          .modify(list => {
            list.items = list.items.map(item => (item.id === localId ? { ...item, id: serverId } : item));
          });
        await this.db.registerIdMapping('shoppingItem', localId, serverId);
        return;
      }
      case 'UPDATE':
        await this.send('put', `${itemsUrl}/${task.entityId}`, task.payload);
        return;
      case 'DELETE':
        await firstValueFrom(this.http.delete(`${itemsUrl}/${task.entityId}`));
        return;
      case 'BULK_DELETE':
        await this.post(`${itemsUrl}/bulk-delete`, (task.payload as { itemIds: string[] }).itemIds);
        return;
      case 'BULK_TRANSFER': {
        const payload = task.payload as BulkTransferTaskPayload;
        const { localProducts, ...requestBody } = payload;
        await this.post(`${itemsUrl}/bulk-transfer`, requestBody);
        if (!this.isSessionActive(sessionId)) return;

        if (localProducts?.length) {
          await this.reconcileBulkTransferredProducts(localProducts, sessionId);
        }
        return;
      }
      case 'BULK_ADD': {
        const payload = task.payload as BulkAddTaskPayload;
        await this.post(`${itemsUrl}/bulk`, payload.items);
        if (!this.isSessionActive(sessionId)) return;

        if (task.parentId) {
          await this.reconcileBulkAddedShoppingItems(task, payload.localItems ?? [], sessionId);
        }
        return;
      }
    }
  }

  private async executeRecipe(task: SyncTask, sessionId: number): Promise<void> {
    const id = task.entityId;

    switch (task.action) {
      case 'CREATE': {
        const server = await this.post<ServerEntity>(this.recipesUrl, task.payload);
        if (!this.isSessionActive(sessionId)) return;
        await this.replaceRecipeId(id, server);
        return;
      }
      case 'UPDATE':
        await this.send('put', `${this.recipesUrl}/${id}`, task.payload);
        return;
      case 'DELETE':
        await firstValueFrom(this.http.delete(`${this.recipesUrl}/${id}`));
        return;
      case 'TOGGLE_FAVORITE':
        await this.post(`${this.recipesUrl}/${id}/favorite`, {});
        return;
      case 'VOTE':
        await this.post(`${this.recipesUrl}/${id}/vote`, task.payload);
        return;
    }
  }

  private async reconcileBulkAddedShoppingItems(
    task: SyncTask,
    localItems: readonly LocalBulkShoppingItem[],
    sessionId: number
  ): Promise<void> {
    const parentId = task.parentId;
    if (!parentId) return;

    let refreshed: ShoppingListDto | undefined;
    try {
      refreshed = await firstValueFrom(this.http.get<ShoppingListDto>(`${this.shoppingUrl}/${parentId}`));
    } catch {
      return;
    }
    if (!refreshed || !this.isSessionActive(sessionId)) return;

    const serverItems = refreshed.items ?? [];
    const idRemap = new Map<string, string>();
    const claimedServerIds = new Set<string>();

    for (const local of localItems) {
      const localName = local.name.trim().toLowerCase();
      const matched = serverItems.find(item => {
        if (!item.id || claimedServerIds.has(item.id)) return false;
        if (local.productId && item.productId === local.productId) return true;
        const serverName = (item.name || item.productName || '').trim().toLowerCase();
        return !local.productId && serverName === localName;
      });

      if (matched?.id && matched.id !== local.localId) {
        claimedServerIds.add(matched.id);
        idRemap.set(local.localId, matched.id);
        await this.db.registerIdMapping('shoppingItem', local.localId, matched.id);
      }
    }

    if (!this.isSessionActive(sessionId)) return;

    const hasPendingFollowup = (await this.db.syncQueue
      .where('entity')
      .equals('shoppingItem')
      .filter(queued => queued.id !== task.id && queued.parentId === parentId)
      .count()) > 0;

    if (!hasPendingFollowup) {
      await this.db.shoppingLists.put({
        ...refreshed,
        items: serverItems,
        isSynced: true,
        updatedAt: Date.now()
      });
    } else if (idRemap.size > 0) {
      await this.db.shoppingLists
        .where('id')
        .equals(parentId)
        .modify(list => {
          list.items = list.items.map(item => {
            const mapped = idRemap.get(item.id);
            return mapped ? { ...item, id: mapped } : item;
          });
        });
    }
  }

  private async reconcileBulkTransferredProducts(
    localProducts: readonly LocalTransferredProduct[],
    sessionId: number
  ): Promise<void> {
    let serverItems: ServerEntity[];
    try {
      const res = await firstValueFrom(this.http.get<ServerEntity[]>(this.pantryUrl));
      serverItems = Array.isArray(res) ? res : [];
    } catch {
      return;
    }
    if (!this.isSessionActive(sessionId)) return;

    const claimedServerIds = new Set<string>();
    for (const local of localProducts) {
      const localLoc = this.normalizeStorageLocation(local.storageLocation);
      const localName = local.name.trim().toLowerCase();

      const matched = serverItems.find(item => {
        if (!item.id || claimedServerIds.has(item.id)) return false;
        const serverLoc = this.normalizeStorageLocation(item.storageLocation);
        if (localLoc && serverLoc && localLoc !== serverLoc) return false;
        if (local.catalogProductId && item.productId === local.catalogProductId) return true;
        const serverName = (item.productName || item.name || '').trim().toLowerCase();
        return !local.catalogProductId && serverName === localName;
      });

      if (!matched?.id) continue;
      claimedServerIds.add(matched.id);

      await this.replaceProductId(local.localId, matched);
      if (!this.isSessionActive(sessionId)) return;
    }
  }

  private normalizeStorageLocation(
    storageLocation?: string,
    locationName?: string
  ): StorageLocationEnum | null {
    const text = `${storageLocation ?? ''} ${locationName ?? ''}`.toLowerCase();
    if (!text.trim()) return null;
    if (text.includes('freezer') || text.includes('zamraż') || text.includes('zamraz')) return 'Freezer';
    if (text.includes('pantry') || text.includes('spiż') || text.includes('spiz')) return 'Pantry';
    if (text.includes('fridge') || text.includes('lodówk') || text.includes('lodowk')) return 'Fridge';
    return null;
  }

  private toPolishLocationName(location: StorageLocationEnum): 'Lodówka' | 'Spiżarnia' | 'Zamrażarka' {
    if (location === 'Freezer') return 'Zamrażarka';
    if (location === 'Pantry') return 'Spiżarnia';
    return 'Lodówka';
  }

  private async replaceProductId(localId: string | undefined, server: ServerEntity | undefined): Promise<void> {
    if (!localId) return;

    const serverId = server?.id;
    const row = await this.db.products.get(localId);

    if (row) {
      const syncedImageUrl = server && 'imageUrl' in server ? server.imageUrl : row.imageUrl;
      const normalizedLoc = this.normalizeStorageLocation(
        server?.storageLocation ?? row.storageLocation,
        row.locationName
      );
      const syncedRow = {
        ...row,
        id: serverId ?? localId,
        isSynced: true,
        catalogProductId: server?.productId ?? row.catalogProductId,
        isCustom: server?.isCustom ?? row.isCustom,
        quantity: server?.quantity ?? row.quantity,
        name: server?.productName ?? row.name,
        ...(normalizedLoc
          ? {
              storageLocation: server?.storageLocation ?? normalizedLoc,
              locationName: this.toPolishLocationName(normalizedLoc)
            }
          : {}),
        imageUrl: syncedImageUrl
      };

      if (serverId && serverId !== localId) {
        await this.db.transaction('rw', this.db.products, async () => {
          await this.db.products.delete(localId);
          await this.db.products.put(syncedRow);
        });
      } else {
        await this.db.products.put(syncedRow);
      }
    }

    if (serverId && serverId !== localId) {
      await this.db.registerIdMapping('product', localId, serverId);
    }
  }

  private async replaceRecipeId(localId: string | undefined, server: ServerEntity | undefined): Promise<void> {
    if (!localId) return;

    const serverId = server?.id ?? server?.recipeId;
    const summary = await this.db.recipes.get(localId);
    const detail = await this.db.recipeDetails.get(localId);

    await this.db.transaction('rw', this.db.recipes, this.db.recipeDetails, async () => {
      if (summary) {
        await this.db.recipes.delete(localId);
        await this.db.recipes.put({ ...summary, recipeId: serverId ?? localId, isSynced: true });
      }
      if (detail) {
        await this.db.recipeDetails.delete(localId);
        await this.db.recipeDetails.put({ ...detail, id: serverId ?? localId });
      }
    });

    if (serverId) {
      await this.db.registerIdMapping('recipe', localId, serverId);
    }
  }

  private async post<T = unknown>(url: string, body: unknown): Promise<T | undefined> {
    return this.send<T>('post', url, body);
  }

  private async send<T = unknown>(method: 'post' | 'put', url: string, body: unknown): Promise<T | undefined> {
    const request$ = method === 'post'
      ? this.http.post<T>(url, body)
      : this.http.put<T>(url, body);
    return await firstValueFrom(request$);
  }
}
