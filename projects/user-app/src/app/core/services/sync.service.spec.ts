import Dexie from 'dexie';
import { IDBKeyRange, indexedDB } from 'fake-indexeddb';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { AuthService } from '@granary/shared';
import { AppDatabase, ProductItem } from '../db/app-database';
import { SyncService } from './sync.service';

Dexie.dependencies.indexedDB = indexedDB;
Dexie.dependencies.IDBKeyRange = IDBKeyRange;

describe('SyncService', () => {
  let db: AppDatabase;
  let sync: SyncService;
  let http: HttpTestingController;
  let isAuthenticated: ReturnType<typeof signal<boolean>>;
  let sessionId: ReturnType<typeof signal<number>>;

  beforeEach(async () => {
    isAuthenticated = signal(true);
    sessionId = signal(1);

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { isAuthenticated, sessionId } }
      ]
    });

    db = TestBed.inject(AppDatabase);
    await Promise.all([db.products.clear(), db.syncQueue.clear(), db.idMap.clear(), db.shoppingLists.clear()]);
    sync = TestBed.inject(SyncService);
    http = TestBed.inject(HttpTestingController);
  });

  const product = (id: string): ProductItem => ({
    id,
    name: 'Mleko',
    isCustom: false,
    quantity: 1,
    unit: 'szt.',
    isSynced: false,
    updatedAt: Date.now()
  });

  const respond = async (method: string, url: string, body: object | number | boolean) => {
    await vi.waitFor(() => http.expectOne(r => r.method === method && r.url === url)).then(req => req.flush(body));
  };

  it('replaces the local product id with the server id and redirects queued changes', async () => {
    await db.products.add(product('local-1'));
    await db.enqueue({ action: 'CREATE', entity: 'product', entityId: 'local-1', payload: { productId: 'p1' } });
    await db.enqueue({ action: 'UPDATE', entity: 'product', entityId: 'local-1', payload: { quantity: 3 } });

    const flushing = sync.flush();
    await respond('POST', '/api/pantry/items', { id: 'server-1' });
    await respond('PUT', '/api/pantry/items/server-1', {});
    await flushing;

    expect(await db.syncQueue.count()).toBe(0);
    expect(await db.products.get('local-1')).toBeUndefined();
    expect((await db.products.get('server-1'))?.isSynced).toBe(true);
    expect(await db.resolveId('local-1')).toBe('server-1');
    expect(sync.syncVersion()).toBe(1);
  });

  it('keeps tasks in the queue when the network is unavailable', async () => {
    await db.enqueue({ action: 'DELETE', entity: 'product', entityId: 'p1', payload: { id: 'p1' } });

    const flushing = sync.flush();
    const req = await vi.waitFor(() => http.expectOne('/api/pantry/items/p1'));
    req.error(new ProgressEvent('error'), { status: 0 });
    await flushing;

    expect(await db.syncQueue.count()).toBe(1);
    expect(sync.pendingCount()).toBe(1);
  });

  it('drops tasks rejected by the server so they do not block the queue', async () => {
    await db.enqueue({ action: 'UPDATE', entity: 'product', entityId: 'p1', payload: {} });
    await db.enqueue({ action: 'DELETE', entity: 'product', entityId: 'p2', payload: { id: 'p2' } });

    const flushing = sync.flush();
    const rejected = await vi.waitFor(() => http.expectOne(r => r.method === 'PUT'));
    rejected.flush({ message: 'invalid' }, { status: 400, statusText: 'Bad Request' });
    await respond('DELETE', '/api/pantry/items/p2', {});
    await flushing;

    expect(await db.syncQueue.count()).toBe(0);
  });

  it('maps temporary shopping list and item ids to server ids', async () => {
    await db.shoppingLists.add({
      id: 'list-local',
      name: 'Zakupy',
      items: [{ id: 'item-local', name: 'Chleb', quantity: 1, unit: 'szt.' }],
      isSynced: false,
      updatedAt: Date.now()
    });
    await db.enqueue({ action: 'CREATE', entity: 'shoppingList', entityId: 'list-local', payload: { name: 'Zakupy' } });
    await db.enqueue({
      action: 'CREATE',
      entity: 'shoppingItem',
      entityId: 'item-local',
      parentId: 'list-local',
      payload: { customName: 'Chleb', quantity: 1, unit: 'szt.' }
    });

    const flushing = sync.flush();
    await respond('POST', '/api/shopping-lists', { id: 'list-server' });
    await respond('POST', '/api/shopping-lists/list-server/items', { id: 'item-server' });
    await flushing;

    const list = await db.shoppingLists.get('list-server');
    expect(list?.items.map(item => item.id)).toEqual(['item-server']);
    expect(await db.shoppingLists.get('list-local')).toBeUndefined();
  });

  it('still maps server id when a locally created product is deleted before syncing', async () => {
    await db.enqueue({ action: 'CREATE', entity: 'product', entityId: 'local-temp', payload: { productId: 'p1' } });
    await db.enqueue({ action: 'DELETE', entity: 'product', entityId: 'local-temp', payload: { id: 'local-temp' } });

    const flushing = sync.flush();
    await respond('POST', '/api/pantry/items', { id: 'server-created' });
    await respond('DELETE', '/api/pantry/items/server-created', {});
    await flushing;

    expect(await db.syncQueue.count()).toBe(0);
    expect(await db.resolveId('local-temp')).toBe('server-created');
  });

  it('removes duplicate local pantry row and updates quantity when server merges on location change', async () => {
    await db.products.bulkPut([
      { ...product('item-a'), catalogProductId: 'cat-1', storageLocation: 'Pantry', quantity: 2 },
      { ...product('item-b'), catalogProductId: 'cat-1', storageLocation: 'Pantry', quantity: 3 }
    ]);
    await db.enqueue({
      action: 'UPDATE',
      entity: 'product',
      entityId: 'item-a',
      payload: { location: 'Pantry', quantity: 2 }
    });

    const flushing = sync.flush();
    await respond('PUT', '/api/pantry/items/item-a', {
      id: 'item-a',
      productId: 'cat-1',
      storageLocation: 'Pantry',
      quantity: 5
    });
    await flushing;

    expect((await db.products.get('item-a'))?.quantity).toBe(5);
    expect(await db.products.get('item-b')).toBeUndefined();
  });

  it('removes duplicate local pantry row on merge even when sibling only has locationName', async () => {
    await db.products.bulkPut([
      { ...product('item-a'), catalogProductId: 'cat-1', locationName: 'Spiżarnia', storageLocation: 'Pantry', quantity: 2 },
      { ...product('item-b'), catalogProductId: 'cat-1', locationName: 'Spiżarnia', quantity: 3 }
    ]);
    await db.enqueue({
      action: 'UPDATE',
      entity: 'product',
      entityId: 'item-a',
      payload: { location: 'Pantry', quantity: 2 }
    });

    const flushing = sync.flush();
    await respond('PUT', '/api/pantry/items/item-a', {
      id: 'item-a',
      productId: 'cat-1',
      storageLocation: 'Pantry',
      quantity: 5
    });
    await flushing;

    expect((await db.products.get('item-a'))?.quantity).toBe(5);
    expect(await db.products.get('item-b')).toBeUndefined();
  });

  it('does not write User A rows or id mappings into the reopened DB if logout occurs mid-request', async () => {
    await db.products.add(product('user-a-local'));
    await db.enqueue({ action: 'CREATE', entity: 'product', entityId: 'user-a-local', payload: { productId: 'p1' } });

    const flushing = sync.flush();
    const req = await vi.waitFor(() => http.expectOne(r => r.method === 'POST' && r.url === '/api/pantry/items'));

    // Simulate logout cleanup wiping IndexedDB while the HTTP request is still in flight
    isAuthenticated.set(false);
    sessionId.update(id => id + 1);
    sync.reset();
    await Promise.all([db.products.clear(), db.syncQueue.clear(), db.idMap.clear(), db.shoppingLists.clear()]);

    req.flush({ id: 'user-a-server', productId: 'p1', productName: 'Mleko', quantity: 1 });
    await flushing;

    expect(await db.products.count()).toBe(0);
    expect(await db.idMap.count()).toBe(0);
    expect(sync.pendingCount()).toBe(0);
  });

  it('does not leak User A synced rows when User B logs in while User A request is in flight', async () => {
    await db.shoppingLists.add({
      id: 'list-a',
      name: 'User A List',
      items: [],
      isSynced: false,
      updatedAt: Date.now()
    });
    await db.enqueue({
      action: 'BULK_ADD',
      entity: 'shoppingItem',
      parentId: 'list-a',
      payload: { items: [{ customName: 'Chleb', quantity: 1, unit: 'szt.' }] }
    });

    const flushing = sync.flush();
    const req = await vi.waitFor(() => http.expectOne(r => r.method === 'POST' && r.url === '/api/shopping-lists/list-a/items/bulk'));

    // Simulate User A logout followed immediately by User B login before User A's response resolves
    isAuthenticated.set(false);
    sessionId.update(id => id + 1);
    await Promise.all([db.products.clear(), db.syncQueue.clear(), db.idMap.clear(), db.shoppingLists.clear()]);
    sessionId.update(id => id + 1);
    isAuthenticated.set(true);

    req.flush(1);
    await flushing;

    expect(await db.shoppingLists.count()).toBe(0);
    expect(await db.idMap.count()).toBe(0);
  });

  it('reconciles local ids for BULK_TRANSFER and redirects subsequent product updates', async () => {
    await db.products.add({
      ...product('local-transferred'),
      catalogProductId: 'cat-milk',
      locationName: 'Spiżarnia',
      storageLocation: 'Pantry',
      quantity: 1
    });
    await db.enqueue({
      action: 'BULK_TRANSFER',
      entity: 'shoppingItem',
      parentId: 'list-1',
      payload: {
        itemIds: ['s-item-1'],
        destinationLocation: 'Pantry',
        localProducts: [
          { localId: 'local-transferred', catalogProductId: 'cat-milk', name: 'Mleko', storageLocation: 'Pantry' }
        ]
      }
    });
    await db.enqueue({
      action: 'UPDATE',
      entity: 'product',
      entityId: 'local-transferred',
      payload: { location: 'Pantry', quantity: 4 }
    });

    const flushing = sync.flush();
    const transferReq = await vi.waitFor(() => http.expectOne('/api/shopping-lists/list-1/items/bulk-transfer'));
    expect(transferReq.request.body).toEqual({ itemIds: ['s-item-1'], destinationLocation: 'Pantry' });
    transferReq.flush(true);

    await respond('GET', '/api/pantry/items', [
      { id: 'server-pantry-1', productId: 'cat-milk', productName: 'Mleko', storageLocation: 'Pantry', quantity: 1 }
    ]);
    await respond('PUT', '/api/pantry/items/server-pantry-1', {
      id: 'server-pantry-1',
      productId: 'cat-milk',
      storageLocation: 'Pantry',
      quantity: 4
    });
    await flushing;

    expect(await db.resolveId('local-transferred')).toBe('server-pantry-1');
    expect(await db.products.get('local-transferred')).toBeUndefined();
    expect((await db.products.get('server-pantry-1'))?.quantity).toBe(4);
    expect(await db.syncQueue.count()).toBe(0);
  });

  it('reconciles local ids for BULK_ADD and redirects queued item updates', async () => {
    await db.shoppingLists.add({
      id: 'list-1',
      name: 'Zakupy',
      items: [{ id: 'local-bulk-1', productId: 'cat-egg', name: 'Jajka', quantity: 6, unit: 'szt.', isBought: false }],
      isSynced: false,
      updatedAt: Date.now()
    });
    await db.enqueue({
      action: 'BULK_ADD',
      entity: 'shoppingItem',
      parentId: 'list-1',
      payload: {
        items: [{ productId: 'cat-egg', quantity: 6, unit: 'szt.' }],
        localItems: [{ localId: 'local-bulk-1', productId: 'cat-egg', name: 'Jajka' }]
      }
    });
    await db.enqueue({
      action: 'UPDATE',
      entity: 'shoppingItem',
      entityId: 'local-bulk-1',
      parentId: 'list-1',
      payload: { isBought: true }
    });

    const flushing = sync.flush();
    await respond('POST', '/api/shopping-lists/list-1/items/bulk', 1);
    await respond('GET', '/api/shopping-lists/list-1', {
      id: 'list-1',
      name: 'Zakupy',
      items: [{ id: 'server-bulk-1', productId: 'cat-egg', name: 'Jajka', quantity: 6, unit: 'szt.', isBought: false }]
    });
    await respond('PUT', '/api/shopping-lists/list-1/items/server-bulk-1', {});
    await flushing;

    expect(await db.resolveId('local-bulk-1')).toBe('server-bulk-1');
    expect((await db.shoppingLists.get('list-1'))?.items.map(i => i.id)).toEqual(['server-bulk-1']);
    expect(await db.syncQueue.count()).toBe(0);
  });

  it('syncs queued RESOLVE tasks for offline consume/waste', async () => {
    await db.enqueue({
      action: 'RESOLVE',
      entity: 'product',
      entityId: 'server-p1',
      payload: { status: 'consume' }
    });

    const flushing = sync.flush();
    await respond('POST', '/api/pantry/items/server-p1/consume', {});
    await flushing;

    expect(await db.syncQueue.count()).toBe(0);
  });
});
