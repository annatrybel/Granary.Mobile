import { Component, ChangeDetectionStrategy, inject, signal, computed, effect, untracked, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { 
  AdminProductsService, 
  CatalogProductDto, 
  CategoryDto, 
  ProductOriginFilter 
} from './services/admin-products.service';
import { AdminSearchBarComponent } from '../shared/components/admin-search-bar/admin-search-bar.component';
import { ProductFormModalComponent } from './components/product-form-modal/product-form-modal.component';
import { APP_ICONS, TranslatePipe, PluralPipe, PrettyUnitPipe, TranslationService, extractApiError, ConfirmModalComponent } from '@granary/shared';
import { buildPagesList, formatDisplayRange } from '../shared/utils/pagination.util';

@Component({
  selector: 'app-admin-products',
  standalone: true,
  imports: [
    CommonModule, 
    FormsModule, 
    AdminSearchBarComponent, 
    ProductFormModalComponent, 
    ConfirmModalComponent,
    TranslatePipe,
    PluralPipe,
    PrettyUnitPipe,
    APP_ICONS
  ],
  templateUrl: './admin-products.component.html',
  styleUrl: './admin-products.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AdminProductsComponent implements OnInit {
  private readonly productsService = inject(AdminProductsService);
  private readonly translationService = inject(TranslationService);

  readonly products = signal<CatalogProductDto[]>([]);
  readonly totalCount = signal<number>(0);
  readonly customProductsCount = signal<number>(0);
  readonly categories = signal<CategoryDto[]>([]);
  readonly isLoading = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);

  readonly editedProduct = signal<CatalogProductDto | null | undefined>(undefined);
  readonly promoteMode = signal<boolean>(false);
  
  readonly productToDelete = signal<CatalogProductDto | null>(null);

  readonly searchQuery = signal<string>('');
  readonly selectedCategoryId = signal<string>('all');
  readonly selectedProductType = signal<ProductOriginFilter>('all');

  readonly pageNumber = signal<number>(1);
  readonly pageSize = signal<number>(10);

  readonly kpiCards = computed(() => {
    this.translationService.currentLang();
    return [
      {
        label: this.translationService.translate('admin.products.kpiCatalogLabel'),
        val: this.totalCount(),
        sub: this.translationService.translate('admin.products.kpiCatalogSub'),
        icon: 'package',
        iconBg: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-800/40'
      },
      {
        label: this.translationService.translate('admin.products.kpiCustomLabel'),
        val: this.customProductsCount(),
        sub: this.translationService.translate('admin.products.kpiCustomSub'),
        badge: this.translationService.translate('admin.products.kpiCustomBadge'),
        icon: 'clock',
        iconBg: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400 border border-amber-100 dark:border-amber-800/40'
      }
    ];
  });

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
        this.loadCategories();
        this.loadProducts();
      });
    });
  }

  ngOnInit(): void {
    this.loadCategories();
    this.loadProducts();
  }

  getDisplayName(product: CatalogProductDto): string {
    if (product.localizedName) return product.localizedName;
    const lang = this.translationService.currentLang();
    if (lang !== 'pl' && product.translations?.[lang]) {
      return product.translations[lang];
    }
    return product.name;
  }

  getDisplayCategoryName(product: CatalogProductDto): string {
    if (product.localizedCategoryName) return product.localizedCategoryName;
    if (product.categoryId) {
      const match = this.categories().find(c => c.id === product.categoryId);
      if (match?.name) return match.name;
    }
    return product.categoryName || this.translationService.translate('admin.products.noCategory');
  }

  loadCategories(): void {
    this.productsService.getCategories().subscribe({
      next: (list) => this.categories.set(list || []),
      error: () => this.categories.set([])
    });
  }

  loadProducts(): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);

    this.productsService
      .getProducts(
        this.pageNumber(), 
        this.pageSize(), 
        this.searchQuery().trim(), 
        this.selectedCategoryId(),
        this.selectedProductType()
      )
      .subscribe({
        next: (result) => {
          this.isLoading.set(false);
          this.products.set(result.items ?? []);
          this.totalCount.set(result.totalCount ?? 0);
          this.customProductsCount.set(result.customProductsCount ?? 0);
        },
        error: (err) => {
          this.isLoading.set(false);
          this.errorMessage.set(
            extractApiError(err, this.translationService.translate('admin.products.loadError'))
          );
        }
      });
  }

  onFilterChange(): void {
    this.pageNumber.set(1);
    this.loadProducts();
  }

  onSearch(): void {
    this.onFilterChange();
  }

  goToPage(page: number | string): void {
    if (typeof page === 'number' && page !== this.pageNumber() && page >= 1 && page <= this.totalPages()) {
      this.pageNumber.set(page);
      this.loadProducts();
    }
  }

  nextPage(): void {
    this.goToPage(this.pageNumber() + 1);
  }

  prevPage(): void {
    this.goToPage(this.pageNumber() - 1);
  }

  editProduct(product: CatalogProductDto): void {
    this.promoteMode.set(false);
    this.editedProduct.set(product);
  }

  promoteProduct(product: CatalogProductDto): void {
    this.promoteMode.set(true);
    this.editedProduct.set(product);
  }

  openCreateProduct(): void {
    this.promoteMode.set(false);
    this.editedProduct.set(null);
  }

  closeProductModal(): void {
    this.promoteMode.set(false);
    this.editedProduct.set(undefined);
  }

  onProductSaved(): void {
    this.closeProductModal();
    this.loadProducts();
  }

  askDeleteProduct(product: CatalogProductDto): void {
    this.productToDelete.set(product);
  }

  cancelDelete(): void {
    this.productToDelete.set(null);
  }

  confirmDelete(): void {
    const target = this.productToDelete();
    if (!target) return;

    this.productsService.deleteProduct(target.id).subscribe({
      next: () => {
        this.productToDelete.set(null);
        this.loadProducts();
      },
      error: (err) => {
        this.productToDelete.set(null);
        this.errorMessage.set(
          extractApiError(err, this.translationService.translate('admin.products.deleteError'))
        );
      }
    });
  }
}