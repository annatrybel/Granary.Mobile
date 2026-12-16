import {
  Component,
  signal,
  computed,
  inject,
  effect,
  untracked,
  OnInit,
  AfterViewInit,
  OnDestroy,
  ElementRef,
  ViewChild,
  ChangeDetectionStrategy
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, ActivatedRoute, Params } from '@angular/router';
import { Subject, Subscription } from 'rxjs';
import { debounceTime, distinctUntilChanged, last } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { RecipeService, DeductedIngredientDto } from './services/recipe.service';
import { ShoppingListService, ShoppingListDto, AddShoppingItemDto } from '../shopping-list/services/shopping-list.service';
import { PantryService } from '../inventory/services/pantry.service';
import {
  RecipeMatchDto,
  RecipeDetailDto,
  RecipeFilters,
  RecipeTabScope,
  DietDto,
  CreateCustomRecipePayload,
  APP_ICONS,
  TranslatePipe,
  PluralPipe,
  PrettyUnitPipe,
  TranslationKey,
  TranslationService,
  ConfirmModalComponent,
  SuccessCheckOverlayComponent,
  extractApiError,
  normalizeUnit,
} from '@granary/shared';

import { RecipeSearchBarComponent } from './components/recipe-search-bar/recipe-search-bar.component';
import { RecipeCardComponent } from './components/recipe-card/recipe-card.component';
import { RecipeDetailSheetComponent } from './components/recipe-detail-sheet/recipe-detail-sheet.component';
import { RecipeFilterSheetComponent } from './components/recipe-filter-sheet/recipe-filter-sheet.component';
import { AddRecipeSheetComponent } from './components/add-recipe-sheet/add-recipe-sheet.component';
import { MealPlanSheetComponent } from './components/meal-plan-sheet/meal-plan-sheet.component';
import { ProfilePreferencesService } from '../profile/services/profile-preferences.service';

interface ScopeTabOption {
  scope: RecipeTabScope;
  labelKey: TranslationKey;
  icon?: string;
}

const VALID_SCOPES: readonly RecipeTabScope[] = ['all', 'favorites', 'custom'];
const isScope = (s: string | null): s is RecipeTabScope =>
  s !== null && (VALID_SCOPES as readonly string[]).includes(s);

@Component({
  selector: 'app-recipes',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RecipeSearchBarComponent,
    RecipeCardComponent,
    RecipeDetailSheetComponent,
    RecipeFilterSheetComponent,
    AddRecipeSheetComponent,
    MealPlanSheetComponent,
    ConfirmModalComponent,
    SuccessCheckOverlayComponent,
    TranslatePipe,
    PluralPipe,
    PrettyUnitPipe,
    APP_ICONS
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './recipes.component.html',
  styleUrl: './recipes.component.scss'
})
export class RecipesComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly recipeService = inject(RecipeService);
  private readonly shoppingListService = inject(ShoppingListService);
  private readonly translationService = inject(TranslationService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly profilePreferencesService = inject(ProfilePreferencesService);
  private readonly pantryService = inject(PantryService);

  @ViewChild('scrollSentinel') scrollSentinel?: ElementRef<HTMLDivElement>;
  private observer?: IntersectionObserver;
  private readonly searchSubject = new Subject<string>();

  private detailSub?: Subscription;
  private fetchSub?: Subscription;
  private dietsSub?: Subscription;
  private initialInFlight = false;
  private detailRequestId = 0;
  private sentinelVisible = false;

  readonly activeScope = signal<RecipeTabScope>('all');
  readonly searchQuery = signal<string>('');
  readonly selectedItemsFilter = signal<string | null>(null);
  readonly recipes = signal<RecipeMatchDto[]>([]);
  readonly isLoading = signal<boolean>(true);
  readonly isLoadingMore = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);

  readonly scopeTabs: readonly ScopeTabOption[] = [
    { scope: 'all', labelKey: 'recipes.scopeAll' },
    { scope: 'favorites', labelKey: 'recipes.scopeFavorites', icon: 'heart' },
    { scope: 'custom', labelKey: 'recipes.scopeCustom', icon: 'book-open' }
  ];

  readonly currentHeaderTitle = computed(() => {
    this.translationService.currentLang();
    if (this.selectedItemsFilter()) return this.translationService.translate('recipes.headerWand');
    if (this.searchQuery()) return this.translationService.translate('recipes.headerSearch');
    if (this.activeScope() === 'favorites') return this.translationService.translate('recipes.headerFavorites');
    if (this.activeScope() === 'custom') return this.translationService.translate('recipes.headerCustom');
    return this.translationService.translate('recipes.headerDefault');
  });

  readonly activeRecipeDetail = signal<RecipeDetailDto | null>(null);
  readonly recipeBeingEdited = signal<RecipeDetailDto | null>(null);
  readonly recipeToDelete = signal<RecipeMatchDto | null>(null);
  readonly recipeForShoppingList = signal<RecipeMatchDto | null>(null);
  readonly isFilterSheetOpen = signal<boolean>(false);
  readonly isAddRecipeOpen = signal<boolean>(false);
  readonly isMealPlanOpen = signal<boolean>(false);

  readonly userShoppingLists = signal<ShoppingListDto[]>([]);
  readonly selectedShoppingListId = signal<string | null>(null);
  readonly isLoadingLists = signal<boolean>(false);
  readonly isAddingToShoppingList = signal<boolean>(false);
  readonly successMessage = signal<string | null>(null);

  private currentPage = 1;
  private readonly pageSize = 20;
  private hasMorePages = true;
  private isFirstLangRun = true;

  readonly diets = signal<DietDto[]>([]);
  readonly defaultDietId = signal<string | null>(null);
  readonly activeFilters = signal<RecipeFilters>({ maxTime: null, sortBy: 'match', dietId: null });

  constructor() {
    this.searchSubject.pipe(debounceTime(350), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe(query => {
        this.searchQuery.set(query);
        this.resetAndReload();
      });

    effect(() => {
      this.translationService.currentLang();
      untracked(() => {
        if (this.isFirstLangRun) {
          this.isFirstLangRun = false;
          return;
        }
        this.loadDiets();
        this.resetAndReload();
      });
    });
  }

  ngOnInit(): void {
    const scopeParam = this.route.snapshot.queryParamMap.get('scope');
    if (isScope(scopeParam)) this.activeScope.set(scopeParam);

    const itemsParam = this.route.snapshot.queryParamMap.get('items');
    if (itemsParam) this.selectedItemsFilter.set(itemsParam);

    const targetRecipeId = this.route.snapshot.queryParamMap.get('recipeId');

    this.loadDiets();

    this.profilePreferencesService.getProfile().subscribe({
      next: profile => {
        const userDietId = profile.dietId ?? null;
        this.defaultDietId.set(userDietId);

        if (targetRecipeId) {
          let listLoaded = false;
          this.recipeService.getById(targetRecipeId).subscribe({
            next: recipe => {
              this.activeRecipeDetail.set(recipe);
              if (!listLoaded) {
                listLoaded = true;
                const matchesUserDiet = !userDietId || recipe.diets?.some(d => d.id === userDietId);
                const initialDietId = matchesUserDiet ? userDietId : null;
                this.activeFilters.update(f => ({ ...f, dietId: initialDietId }));
                this.fetchData(true);
              }
            },
            error: () => {
              if (!listLoaded) {
                listLoaded = true;
                this.activeFilters.update(f => ({ ...f, dietId: userDietId }));
                this.fetchData(true);
              }
            }
          });
        } else {
          this.activeFilters.update(f => ({ ...f, dietId: userDietId }));
          this.fetchData(true);
        }
      },
      error: () => this.fetchData(true)
    });
  }

  ngAfterViewInit(): void {
    if (typeof IntersectionObserver === 'undefined' || !this.scrollSentinel?.nativeElement) return;

    this.observer = new IntersectionObserver(
      entries => {
        this.sentinelVisible = entries.some(entry => entry.isIntersecting);
        if (this.sentinelVisible) {
          this.loadMoreIfNeeded();
        }
      },
      { rootMargin: '240px 0px' }
    );
    this.observer.observe(this.scrollSentinel.nativeElement);
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
    this.fetchSub?.unsubscribe();
    this.detailSub?.unsubscribe();
    this.dietsSub?.unsubscribe();
  }

  private loadDiets(): void {
    this.dietsSub?.unsubscribe();
    this.dietsSub = this.recipeService.getDiets().subscribe({
      next: (d) => this.diets.set(d),
      error: () => this.diets.set([])
    });
  }

  setScope(scope: RecipeTabScope): void {
    if (this.activeScope() === scope) return;
    this.activeScope.set(scope);
    this.updateQuery({ scope: scope === 'all' ? null : scope });
    this.resetAndReload();
  }

  onSearchChange(query: string): void {
    this.searchSubject.next(query);
  }

  onFiltersApplied(filters: RecipeFilters): void {
    this.activeFilters.set(filters);
    this.resetAndReload();
  }

  onFiltersReset(): void {
    this.activeFilters.set({ maxTime: null, sortBy: 'match', dietId: this.defaultDietId() });
    this.resetAndReload();
  }

  clearSelectedItemsFilter(): void {
    this.selectedItemsFilter.set(null);
    this.updateQuery({ items: null });
    this.resetAndReload();
  }

  private updateQuery(queryParams: Params): void {
    this.router.navigate([], { relativeTo: this.route, queryParams, queryParamsHandling: 'merge', replaceUrl: true });
  }

  private resetAndReload(): void {
    this.currentPage = 1;
    this.hasMorePages = true;
    this.recipes.set([]);
    this.fetchData(true);
  }

  private fetchData(isInitial: boolean): void {
    if (isInitial) {
      this.isLoading.set(true);
      this.errorMessage.set(null);
    } else {
      this.isLoadingMore.set(true);
    }

    const filters = this.activeFilters();
    this.fetchSub?.unsubscribe();
    this.initialInFlight = isInitial;

    this.fetchSub = this.recipeService.getRecipes({
      scope: this.activeScope(),
      query: this.searchQuery(),
      items: this.selectedItemsFilter() || undefined,
      maxTime: filters.maxTime,
      sortBy: filters.sortBy,
      dietId: filters.dietId,
      page: this.currentPage,
      pageSize: this.pageSize
    }).subscribe({
      next: (res) => {
        const newItems = res?.items ?? [];
        this.hasMorePages = res?.hasMore ?? (newItems.length === this.pageSize);
        if (isInitial) this.recipes.set(newItems);
        else this.recipes.update(curr => [...curr, ...newItems]);
        this.isLoading.set(false);
        this.isLoadingMore.set(false);
      },
      complete: () => {
        this.initialInFlight = false;
        this.loadMoreIfNeeded();
      },
      error: () => {
        this.initialInFlight = false;
        if (isInitial && this.recipes().length === 0) {
          this.errorMessage.set(this.translationService.translate('recipes.loadError'));
        }
        this.isLoading.set(false);
        this.isLoadingMore.set(false);
        if (!isInitial) this.hasMorePages = false;
      }
    });
  }

  private loadMoreIfNeeded(): void {
    if (!this.sentinelVisible || this.initialInFlight || this.isLoading() || this.isLoadingMore() || !this.hasMorePages) return;
    this.currentPage++;
    this.fetchData(false);
  }

  toggleFavorite(recipeId: string): void {
    if (!recipeId) return;
    this.updateFavState(recipeId);

    this.recipeService.toggleFavorite(recipeId).subscribe({
      error: () => this.updateFavState(recipeId)
    });
  }

  private updateFavState(id: string): void {
    this.recipes.update(list => list.map(r => r.recipeId === id ? { ...r, isFavorite: !r.isFavorite } : r));
    this.activeRecipeDetail.update(curr => curr?.id === id ? { ...curr, isFavorite: !curr.isFavorite } : curr);
  }

  openAddRecipe(): void {
    this.recipeBeingEdited.set(null);
    this.isAddRecipeOpen.set(true);
  }

  openEditRecipe(recipe: RecipeMatchDto): void {
    this.recipeService.getById(recipe.recipeId).pipe(last()).subscribe(detail => {
      this.recipeBeingEdited.set(detail);
      this.isAddRecipeOpen.set(true);
    });
  }

  closeAddOrEditRecipe(): void {
    this.recipeBeingEdited.set(null);
    this.isAddRecipeOpen.set(false);
  }

  onSaveRecipePayload(payload: CreateCustomRecipePayload): void {
    const edited = this.recipeBeingEdited();
    const action$ = edited ? this.recipeService.updateRecipe(edited.id, payload) : this.recipeService.createRecipe(payload);

    action$.subscribe({
      next: () => {
        this.closeAddOrEditRecipe();
        if (!edited) this.activeScope.set('custom');
        this.resetAndReload();
      },
      error: (err: unknown) => {
        alert(extractApiError(err, this.translationService.translate('recipes.saveError')));
      }
    });
  }

  askDeleteRecipe(recipe: RecipeMatchDto): void {
    this.recipeToDelete.set(recipe);
  }

  cancelDeleteRecipe(): void {
    this.recipeToDelete.set(null);
  }

  confirmDeleteRecipe(): void {
    const target = this.recipeToDelete();
    if (!target) return;

    this.recipeService.deleteRecipe(target.recipeId).subscribe({
      next: () => {
        this.recipes.update(list => list.filter(r => r.recipeId !== target.recipeId));
        this.recipeToDelete.set(null);
      },
      error: (err: unknown) => {
        this.recipeToDelete.set(null);
        alert(extractApiError(err, this.translationService.translate('recipes.deleteError')));
      }
    });
  }

  openRecipeDetail(recipeId: string, summary?: RecipeMatchDto): void {
    if (!recipeId) return;
    this.detailSub?.unsubscribe();
    const reqId = ++this.detailRequestId;

    this.activeRecipeDetail.set(summary ? {
      ...summary,
      id: summary.recipeId,
      instructions: '',
      isCustom: summary.isCustom ?? false,
      likesCount: 0,
      dislikesCount: 0,
      ingredients: []
    } : null);

    this.detailSub = this.recipeService.getById(recipeId).subscribe({
      next: (detail) => {
        if (reqId === this.detailRequestId) this.activeRecipeDetail.set(detail);
      },
      error: () => this.detailSub = undefined
    });
  }

  onCloseRecipeDetail(): void {
    this.detailSub?.unsubscribe();
    this.detailSub = undefined;
    this.detailRequestId++;
    this.activeRecipeDetail.set(null);
    if (this.route.snapshot.queryParamMap.has('recipeId')) {
      this.updateQuery({ recipeId: null });
    }
  }

  openShoppingListModal(recipe: RecipeMatchDto): void {
    this.recipeForShoppingList.set(recipe);
    this.isLoadingLists.set(true);

    this.shoppingListService.getMyLists().subscribe({
      next: (lists) => {
        this.userShoppingLists.set(lists || []);
        if (lists?.[0]) this.selectedShoppingListId.set(lists[0].id);
        this.isLoadingLists.set(false);
      },
      error: () => this.isLoadingLists.set(false)
    });
  }

  confirmAddMissingToShoppingList(recipe: RecipeMatchDto): void {
    const listId = this.selectedShoppingListId();
    if (!listId) {
      alert(this.translationService.translate('recipes.chooseListAlert'));
      return;
    }

    if (!recipe.missingIngredients?.length) {
      this.recipeForShoppingList.set(null);
      return;
    }

    this.isAddingToShoppingList.set(true);
    const payload: AddShoppingItemDto[] = recipe.missingIngredients.map(item => ({
      productId: item.productId || undefined,
      customName: item.productId ? undefined : item.productName,
      productName: item.productName,
      quantity: item.quantity > 0 ? item.quantity : 1,
      unit: item.unit
    }));

    this.shoppingListService.addItemsBulk(listId, payload).subscribe({
      next: (addedCount) => {
        this.isAddingToShoppingList.set(false);
        this.recipeForShoppingList.set(null);
        this.successMessage.set(
          addedCount === 0
            ? this.translationService.translate('recipes.allAlreadyOnList')
            : this.translationService.plural('recipes.addedSuccess', addedCount)
        );
      },
      error: () => {
        this.isAddingToShoppingList.set(false);
        alert(this.translationService.translate('recipes.addedError'));
      }
    });
  }

  onRecipeCooked(deducted: DeductedIngredientDto[]): void {
    if (deducted && deducted.length > 0) {
      const itemsSummary = deducted
        .map(i => {
          const code = normalizeUnit(i.unit);
          const unitLabel = this.translationService.tryTranslate(`units.short.${code}`) ?? i.unit;
          return `${i.productName} (-${i.quantity} ${unitLabel})`;
        })
        .join(', ');

      this.successMessage.set(
        this.translationService.translate('recipes.cookedSuccess', { items: itemsSummary })
      );
    } else {
      this.successMessage.set(
        this.translationService.translate('recipes.cookedSuccessEmpty')
      );
    }

    this.resetAndReload();
    void this.pantryService.loadInitialData();
  }
}