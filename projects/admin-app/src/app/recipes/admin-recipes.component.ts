import { Component, ChangeDetectionStrategy, inject, signal, computed, effect, untracked, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { 
  AdminRecipesService, 
  AdminRecipeItem, 
  AdminRecipeKpis, 
  DietDto 
} from './services/admin-recipes.service';
import { ConfirmModalComponent, APP_ICONS, TranslatePipe, PluralPipe, TranslationService, extractApiError } from '@granary/shared';
import { AdminSearchBarComponent } from '../shared/components/admin-search-bar/admin-search-bar.component';
import { RecipeFormModalComponent } from './components/recipe-form-modal/recipe-form-modal.component';
import { buildPagesList, formatDisplayRange } from '../shared/utils/pagination.util';

@Component({
  selector: 'app-admin-recipes',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ConfirmModalComponent,
    AdminSearchBarComponent,
    RecipeFormModalComponent,
    TranslatePipe,
    PluralPipe,
    APP_ICONS
  ],
  templateUrl: './admin-recipes.component.html',
  styleUrl: './admin-recipes.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AdminRecipesComponent implements OnInit {
  private readonly recipesService = inject(AdminRecipesService);
  private readonly translationService = inject(TranslationService);

  readonly kpis = signal<AdminRecipeKpis | null>(null);
  readonly recipes = signal<AdminRecipeItem[]>([]);
  readonly diets = signal<DietDto[]>([]);
  readonly totalCount = signal(0);
  readonly isLoading = signal(false);
  readonly errorMessage = signal<string | null>(null);

  readonly recipeToDelete = signal<AdminRecipeItem | null>(null);
  readonly recipeIdToEdit = signal<string | null | undefined>(undefined);

  readonly searchQuery = signal('');
  readonly selectedDietId = signal<string | null>(null);
  readonly onlyNeedsAttention = signal(false);

  readonly pageNumber = signal(1);
  readonly pageSize = signal(10);

  readonly totalPages = computed(() => Math.ceil(this.totalCount() / this.pageSize()) || 1);
  readonly displayRange = computed(() => {
    this.translationService.currentLang();
    return formatDisplayRange(this.pageNumber(), this.pageSize(), this.totalCount(), this.translationService);
  });
  readonly pagesList = computed<(number | string)[]>(() => buildPagesList(this.pageNumber(), this.totalPages()));

  private isFirstLangRun = true;

  constructor() {
    effect(() => {
      this.translationService.currentLang();
      untracked(() => {
        if (this.isFirstLangRun) {
          this.isFirstLangRun = false;
          return;
        }
        this.loadDiets();
        this.loadRecipes();
      });
    });
  }

  ngOnInit(): void {
    this.loadDiets();
    this.loadKpis();
    this.loadRecipes();
  }

  loadDiets(): void {
    this.recipesService.getDiets().subscribe({
      next: (data) => this.diets.set(data),
      error: () => this.diets.set([])
    });
  }

  loadKpis(): void {
    this.recipesService.getKpis().subscribe({
      next: (d) => this.kpis.set(d),
      error: () => this.kpis.set(null)
    });
  }

  loadRecipes(): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);

    this.recipesService.getRecipes({
      search: this.searchQuery().trim(),
      dietId: this.selectedDietId(),
      needsAttention: this.onlyNeedsAttention() ? true : null,
      pageNumber: this.pageNumber(),
      pageSize: this.pageSize()
    }).subscribe({
      next: (res) => {
        this.isLoading.set(false);
        this.recipes.set(res.items || []);
        this.totalCount.set(res.totalCount || 0);
      },
      error: (err: unknown) => {
        this.isLoading.set(false);
        this.errorMessage.set(
          extractApiError(err, this.translationService.translate('admin.recipes.loadError'))
        );
      }
    });
  }

  onFilterChange(): void {
    this.pageNumber.set(1);
    this.loadRecipes();
  }

  toggleNeedsAttentionFilter(): void {
    this.onlyNeedsAttention.update(v => !v);
    this.onFilterChange();
  }

  goToPage(page: number | string): void {
    if (typeof page === 'number' && page !== this.pageNumber() && page >= 1 && page <= this.totalPages()) {
      this.pageNumber.set(page);
      this.loadRecipes();
    }
  }

  nextPage(): void {
    if (this.pageNumber() < this.totalPages()) {
      this.pageNumber.update(p => p + 1);
      this.loadRecipes();
    }
  }

  prevPage(): void {
    if (this.pageNumber() > 1) {
      this.pageNumber.update(p => p - 1);
      this.loadRecipes();
    }
  }

  editRecipe(recipe: AdminRecipeItem): void {
    this.recipeIdToEdit.set(recipe.id);
  }

  closeRecipeModal(): void {
    this.recipeIdToEdit.set(undefined);
  }

  onRecipeSaved(): void {
    this.closeRecipeModal();
    this.loadKpis();
    this.loadRecipes();
  }

  askDeleteRecipe(recipe: AdminRecipeItem): void {
    this.recipeToDelete.set(recipe);
  }

  cancelDelete(): void {
    this.recipeToDelete.set(null);
  }

  confirmDelete(): void {
    const target = this.recipeToDelete();
    if (!target) return;

    this.recipesService.deleteRecipe(target.id).subscribe({
      next: () => {
        this.recipes.update(list => list.filter(r => r.id !== target.id));
        this.totalCount.update(c => Math.max(0, c - 1));
        this.recipeToDelete.set(null);
        this.loadKpis();
      },
      error: (err: unknown) => {
        alert(extractApiError(err, this.translationService.translate('admin.recipes.deleteError')));
        this.recipeToDelete.set(null);
      }
    });
  }

  openCreateRecipe(): void {
    this.recipeIdToEdit.set(null);
  }

  getDietBadgeClass(code: string): string {
    switch (code.toLowerCase()) {
      case 'vegan': return 'bg-emerald-100 text-emerald-800';
      case 'vegetarian': return 'bg-lime-100 text-lime-800';
      case 'pescetarian': return 'bg-amber-100 text-amber-800';
      case 'keto': return 'bg-purple-100 text-purple-800';
      case 'gluten_free': return 'bg-sky-100 text-sky-800';
      case 'lactose_free': return 'bg-orange-100 text-orange-800';
      default: return 'bg-neutral-100 text-neutral-600';
    }
  }
}