import { Component, ChangeDetectionStrategy, inject, signal, computed, OnInit } from '@angular/core';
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
import { APP_ICONS, extractApiError, ConfirmModalComponent } from '@granary/shared'; 

@Component({
  selector: 'app-admin-products',
  standalone: true,
  imports: [
    CommonModule, 
    FormsModule, 
    AdminSearchBarComponent, 
    ProductFormModalComponent, 
    ConfirmModalComponent,
    APP_ICONS
  ],
  templateUrl: './admin-products.component.html',
  styleUrl: './admin-products.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AdminProductsComponent implements OnInit {
  private readonly productsService = inject(AdminProductsService);

  readonly products = signal<CatalogProductDto[]>([]);
  readonly totalCount = signal<number>(0);
  readonly customProductsCount = signal<number>(0);
  readonly categories = signal<CategoryDto[]>([]);
  readonly isLoading = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);

  readonly editedProduct = signal<CatalogProductDto | null | undefined>(undefined);
  
  readonly productToDelete = signal<CatalogProductDto | null>(null);

  readonly searchQuery = signal<string>('');
  readonly selectedCategoryId = signal<string>('all');
  readonly selectedProductType = signal<ProductOriginFilter>('all');

  readonly pageNumber = signal<number>(1);
  readonly pageSize = signal<number>(10);

  readonly kpiCards = computed(() => [
    {
      label: 'Pozycje w katalogu',
      val: this.totalCount(),
      sub: 'Zgodne z aktualnymi filtrami',
      icon: 'package',
      iconBg: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400 border border-emerald-100 dark:border-emerald-800/40'
    },
    {
      label: 'Produkty użytkowników',
      val: this.customProductsCount(),
      sub: 'Własne pozycje dodane przez użytkowników',
      badge: 'Własne',
      icon: 'clock',
      iconBg: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-400 border border-amber-100 dark:border-amber-800/40'
    }
  ]);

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
    this.loadCategories();
    this.loadProducts();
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
          this.errorMessage.set(extractApiError(err, 'Błąd pobierania bazy produktów.'));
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
    this.editedProduct.set(product);
  }

  openCreateProduct(): void {
    this.editedProduct.set(null);
  }

  closeProductModal(): void {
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
        this.errorMessage.set(extractApiError(err, 'Błąd usuwania produktu.'));
      }
    });
  }
}