import { 
  Component, 
  signal, 
  computed, 
  inject, 
  OnInit, 
  OnDestroy,
  effect,
  untracked,
  ChangeDetectionStrategy, 
  HostListener 
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subscription } from 'rxjs';
import { ShoppingListService } from './services/shopping-list.service';
import { PantryService } from '../inventory/services/pantry.service';
import { SyncService } from '../core/services/sync.service';
import { 
  TranslationService, 
  APP_ICONS, 
  TranslatePipe, 
  PluralPipe,
  ConfirmModalComponent,
  ShoppingListItem, 
  RestockSuggestion, 
  CatalogProductDto, 
  ShoppingListDto, 
  ShoppingItemDto,
  normalizeUnit,
  toCanonicalUnit,
} from '@granary/shared';
import { ProductItem } from '../core/db/app-database';
import { CatalogSearchBarComponent } from '../shared/components/catalog-search-bar/catalog-search-bar.component';
import { RestockSuggestionsComponent } from './components/restock-suggestions/restock-suggestions.component';
import { ShoppingItemCardComponent } from './components/shopping-item-card/shopping-item-card.component';

@Component({
  selector: 'app-shopping-list',
  standalone: true,
  imports: [
    CommonModule,
    ConfirmModalComponent,
    CatalogSearchBarComponent,
    RestockSuggestionsComponent,
    ShoppingItemCardComponent,
    TranslatePipe,
    PluralPipe,
    APP_ICONS,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './shopping-list.component.html',
  styleUrl: './shopping-list.component.scss'
})
export class ShoppingListComponent implements OnInit, OnDestroy {
  private readonly shoppingService = inject(ShoppingListService);
  private readonly pantryService = inject(PantryService);
  private readonly syncService = inject(SyncService);
  protected readonly translationService = inject(TranslationService);

  private isFirstLangRun = true;
  private isFirstSyncRun = true;
  private listsSub?: Subscription;
  private detailsSub?: Subscription;

  readonly isLoading = signal<boolean>(true);
  readonly userLists = signal<ShoppingListDto[]>([]);
  readonly currentList = signal<ShoppingListDto | null>(null);
  readonly items = signal<ShoppingListItem[]>([]);

  readonly isNewListModalOpen = signal<boolean>(false);
  readonly newListName = signal<string>('');
  readonly isOptionsMenuOpen = signal<boolean>(false);
  readonly itemToDelete = signal<ShoppingListItem | null>(null);
  readonly listToDelete = signal<ShoppingListDto | null>(null);

  readonly suggestions = computed<RestockSuggestion[]>(() => {
    this.translationService.currentLang();
    const products: ProductItem[] = this.pantryService.products() || [];
    const existingNames = new Set(this.items().map(i => i.name?.trim().toLowerCase()));

    const expiredText = this.translationService.translate('dashboard.expired');
    const todayText = this.translationService.translate('dashboard.today');
    const hours24Text = this.translationService.translate('dashboard.hours24');
    const pantryLabel = this.translationService.translate('inventory.locPantry');

    return products
      .filter(p => (p.expiryDays ?? 99) <= 7 && !existingNames.has(p.name?.trim().toLowerCase()))
      .sort((a, b) => (a.expiryDays ?? 0) - (b.expiryDays ?? 0))
      .slice(0, 5)
      .map(p => {
        const days = p.expiryDays ?? 0;
        const timeLeftText = days < 0
          ? expiredText
          : days === 0
            ? todayText
            : days === 1
              ? hours24Text
              : this.translationService.plural('dashboard.daysLeft', days);
        const unitCode = normalizeUnit(p.unit || 'pcs');
        const unitLabel = this.translationService.tryTranslate(`units.short.${unitCode}`) ?? (p.unit || 'pcs');
        return {
          id: p.id,
          name: p.name,
          categoryName: p.categoryName || p.category || pantryLabel,
          locationName: p.locationName || pantryLabel,
          quantityDesc: `${p.quantity || 1} ${unitLabel}`,
          timeLeftText
        };
      });
  });

  readonly checkedCount = computed<number>(() => this.items().filter(i => i.isChecked).length);
  readonly totalCount = computed<number>(() => this.items().length);

  constructor() {
    effect(() => {
      this.translationService.currentLang();
      untracked(() => {
        if (this.isFirstLangRun) {
          this.isFirstLangRun = false;
          return;
        }
        const cur = this.currentList();
        this.loadLists(cur?.id);
      });
    });

    // Reakcja na synchronizację offline (IndexedDB / Cache)
    effect(() => {
      this.syncService.syncVersion();
      untracked(() => {
        if (this.isFirstSyncRun) {
          this.isFirstSyncRun = false;
          return;
        }
        const cur = this.currentList();
        this.shoppingService.getCachedLists().subscribe(lists => this.userLists.set(this.sortLists(lists || [])));
        if (cur) {
          this.shoppingService.getCachedListDetails(cur.id).subscribe(dto => dto && this.applyList(dto));
        }
      });
    });
  }

  ngOnInit(): void {
    this.loadLists();
  }

  ngOnDestroy(): void {
    this.listsSub?.unsubscribe();
    this.detailsSub?.unsubscribe();
  }

  @HostListener('document:click', ['$event'])
  onDocClick(e: MouseEvent): void {
    if (!(e.target as HTMLElement)?.closest('.options-menu-wrapper')) {
      this.isOptionsMenuOpen.set(false);
    }
  }

  getListDisplayName(list: ShoppingListDto): string {
    return list.isMain
      ? this.translationService.translate('shopping.defaultListName')
      : list.name;
  }

  private sortLists(lists: ShoppingListDto[]): ShoppingListDto[] {
    return [...lists].sort((a, b) => (b.isMain ? 1 : 0) - (a.isMain ? 1 : 0) || (a.name || '').localeCompare(b.name || ''));
  }

  loadLists(selectListId?: string): void {
    this.isLoading.set(true);
    let detailsRequestedFor: string | null = null;

    this.listsSub?.unsubscribe();
    this.listsSub = this.shoppingService.getMyLists().subscribe({
      next: rawLists => {
        const lists = this.sortLists(rawLists || []);
        this.userLists.set(lists);

        if (lists.length > 0) {
          const defaultTarget = lists.find(l => l.isMain) || lists[0];
          const target = selectListId ? (lists.find(l => l.id === selectListId) || defaultTarget) : defaultTarget;

          if (target.id !== detailsRequestedFor) {
            detailsRequestedFor = target.id;
            this.loadListDetails(target.id);
          }
        } else {
          const defaultName = this.translationService.translate('shopping.defaultListName');
          this.shoppingService.createList({ name: defaultName }).subscribe(newList => {
            this.userLists.set([newList]);
            this.loadListDetails(newList.id);
          });
        }
      },
      error: () => this.isLoading.set(false)
    });
  }

  loadListDetails(listId: string): void {
    this.detailsSub?.unsubscribe();
    this.detailsSub = this.shoppingService.getListDetails(listId).subscribe({
      next: dto => {
        this.applyList(dto);
        this.isLoading.set(false);
      },
      error: () => this.isLoading.set(false)
    });
  }

  private applyList(dto: ShoppingListDto): void {
    this.currentList.set(dto);
    const defaultProductName = this.translationService.translate('shopping.defaultProductName');
    const defaultCategory = this.translationService.translate('common.other');
    this.items.set((dto.items || []).map((i: ShoppingItemDto) => ({
      id: i.id,
      productId: i.productId || null,
      name: i.productName || i.name || defaultProductName,
      categoryName: i.categoryName || i.category || defaultCategory,
      quantity: Number(i.quantity) || 1,
      unit: toCanonicalUnit(i.unit),
      isChecked: !!i.isBought
    })));
  }

  switchList(list: ShoppingListDto): void {
    if (this.currentList()?.id !== list.id) {
      this.loadListDetails(list.id);
    }
  }

  private addItemToCurrentList(name: string, category: string, quantity = 1, unit = 'pcs', productId?: string | null): void {
    const list = this.currentList();
    const trimmed = name.trim();
    if (!list || !trimmed) return;

    const canonicalUnit = toCanonicalUnit(unit);
    this.shoppingService.addItem(list.id, {
      productId: productId || undefined,
      customName: productId ? undefined : trimmed,
      productName: trimmed,
      categoryName: category,
      quantity,
      unit: canonicalUnit
    }).subscribe({
      next: created => {
        const added: ShoppingListItem = {
          id: created.id,
          productId: created.productId ?? null,
          name: created.productName || created.name || trimmed,
          categoryName: created.categoryName || category,
          quantity: Number(created.quantity) || quantity,
          unit: toCanonicalUnit(created.unit || canonicalUnit),
          isChecked: !!created.isBought
        };
        this.items.update(curr => [added, ...curr.filter(item => item.id !== added.id)]);
      },
      error: error => console.error('Nie udało się dodać produktu do listy:', error)
    });
  }

  onAddCatalog(prod: CatalogProductDto): void {
    this.addItemToCurrentList(
      prod.name,
      prod.categoryName || prod.category || this.translationService.translate('common.other'),
      1,
      toCanonicalUnit(prod.defaultUnit),
      prod.id
    );
  }

  onAddCustom(name: string): void {
    this.addItemToCurrentList(name, this.translationService.translate('shopping.customCategory'));
  }

  onAddSuggestion(sug: RestockSuggestion): void {
    this.addItemToCurrentList(sug.name, sug.categoryName, 1, 'pcs');
  }

  onToggleCheck(id: string): void {
    const list = this.currentList();
    let isChecked = false;
    this.items.update(items => items.map(i => i.id === id ? { ...i, isChecked: (isChecked = !i.isChecked) } : i));

    if (list) {
      this.shoppingService.updateItem(list.id, id, { isBought: isChecked }).subscribe();
    }
  }

  onChangeQuantity(id: string, change: { quantity: number; unit: string }): void {
    const list = this.currentList();
    this.items.update(items => items.map(item => item.id === id
      ? { ...item, quantity: change.quantity, unit: change.unit }
      : item));

    if (list) {
      this.shoppingService.updateItem(list.id, id, {
        quantity: change.quantity,
        unit: change.unit
      }).subscribe({
        error: error => console.error('Nie udało się zaktualizować ilości produktu:', error)
      });
    }
  }

  askRemoveItem(item: ShoppingListItem, event?: Event): void {
    event?.stopPropagation();
    this.itemToDelete.set(item);
  }

  cancelDelete(): void {
    this.itemToDelete.set(null);
  }

  confirmDelete(): void {
    const item = this.itemToDelete();
    const list = this.currentList();
    if (!item || !list) return;

    this.items.update(l => l.filter(i => i.id !== item.id));
    this.itemToDelete.set(null);

    this.shoppingService.deleteItem(list.id, item.id).subscribe();
  }

  toggleOptionsMenu(event: Event): void {
    event.stopPropagation();
    this.isOptionsMenuOpen.update(v => !v);
  }

  async shareList(): Promise<void> {
    this.isOptionsMenuOpen.set(false);
    const list = this.currentList();
    if (!list) return;

    const itemsToShare = this.items().filter(item => !item.isChecked);
    if (itemsToShare.length === 0) {
      alert(this.translationService.translate('shopping.nothingToShare'));
      return;
    }

    const listDisplayName = this.getListDisplayName(list);
    const header = this.translationService.translate('shopping.shareMessageHeader', { listName: listDisplayName });
    const summary = this.translationService.translate('shopping.shareMessageSummary', { count: itemsToShare.length });

    const formattedText = [
      header,
      '',
      ...itemsToShare.map(item => {
        const code = normalizeUnit(item.unit);
        const unitLabel = this.translationService.tryTranslate(`units.short.${code}`) ?? item.unit;
        return `• ${item.name} (${item.quantity} ${unitLabel})`;
      }),
      '',
      summary
    ].join('\n');

    if (navigator.share) {
      try {
        await navigator.share({ title: listDisplayName, text: formattedText });
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        alert(this.translationService.translate('shopping.shareError'));
      }
      return;
    }

    try {
      await navigator.clipboard.writeText(formattedText);
      alert(this.translationService.translate('shopping.copiedToClipboard'));
    } catch {
      alert(this.translationService.translate('shopping.copyError'));
    }
  }

  clearBoughtItems(): void {
    this.isOptionsMenuOpen.set(false);
    const list = this.currentList();
    const ids = this.items().filter(i => i.isChecked).map(i => i.id);
    this.items.update(l => l.filter(i => !i.isChecked));
    if (list && ids.length) this.shoppingService.deleteSelectedItems(list.id, ids).subscribe();
  }

  moveBoughtToPantry(): void {
    const list = this.currentList();
    const checkedIds = this.items().filter(i => i.isChecked).map(i => i.id);
    if (!list || checkedIds.length === 0) return;

    this.shoppingService.bulkTransfer(list.id, { itemIds: checkedIds, destinationLocation: 'Pantry' }).subscribe(() => {
      this.loadListDetails(list.id);
      void this.pantryService.loadInitialData();
    });
  }


  openNewListModal(): void {
    this.newListName.set('');
    this.isNewListModalOpen.set(true);
  }

  closeNewListModal(): void {
    this.isNewListModalOpen.set(false);
  }

  confirmCreateList(): void {
    const name = this.newListName().trim();
    if (!name) return;
    this.shoppingService.createList({ name }).subscribe(newList => {
      this.isNewListModalOpen.set(false);
      this.loadLists(newList.id);
    });
  }

  deleteCurrentList(): void {
    this.isOptionsMenuOpen.set(false);
    const list = this.currentList();
    if (list && !list.isMain) this.listToDelete.set(list);
  }

  cancelDeleteList(): void {
    this.listToDelete.set(null);
  }

  confirmDeleteList(): void {
    const list = this.listToDelete();
    this.listToDelete.set(null);
    if (list && !list.isMain) {
      this.shoppingService.deleteList(list.id).subscribe(() => this.loadLists());
    }
  }
}