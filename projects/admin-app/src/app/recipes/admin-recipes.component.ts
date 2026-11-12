import { Component, ChangeDetectionStrategy, inject, signal, computed, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { 
  AdminRecipesService, 
  AdminRecipeItem, 
  AdminRecipeKpis, 
  DietDto 
} from './services/admin-recipes.service';
import { ConfirmModalComponent, APP_ICONS } from '@granary/shared';
import { AdminSearchBarComponent } from '../shared/components/admin-search-bar/admin-search-bar.component';
import { RecipeFormModalComponent } from './components/recipe-form-modal/recipe-form-modal.component';

@Component({
  selector: 'app-admin-recipes',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    ConfirmModalComponent,
    AdminSearchBarComponent,
    RecipeFormModalComponent,
    APP_ICONS
  ],
  templateUrl: './admin-recipes.component.html',
  styleUrl: './admin-recipes.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AdminRecipesComponent implements OnInit {
  private readonly recipesService = inject(AdminRecipesService);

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
    const total = this.totalCount();
    if (total === 0) return '0 z 0';
    const start = (this.pageNumber() - 1) * this.pageSize() + 1;
    const end = Math.min(this.pageNumber() * this.pageSize(), total);
    return `${start}–${end} z ${total}`;
  });

  readonly pagesList = computed<(number | string)[]>(() => {
    const total = this.totalPages();
    const current = this.pageNumber();

    if (total <= 5) return Array.from({ length: total }, (_, i) => i + 1);
    if (current <= 3) return [1, 2, 3, '...', total];
    if (current >= total - 2) return [1, '...', total - 2, total - 1, total];
    return [1, '...', current, '...', total];
  });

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
      error: (err) => {
        this.isLoading.set(false);
        this.errorMessage.set(err?.error?.detail || err?.error?.message || 'Błąd pobierania bazy dań.');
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
      error: (err) => {
        alert(err?.error?.detail || 'Błąd usuwania dania.');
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