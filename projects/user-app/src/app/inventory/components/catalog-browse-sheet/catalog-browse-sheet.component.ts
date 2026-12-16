import {
  Component,
  input,
  output,
  signal,
  inject,
  OnInit,
  ChangeDetectionStrategy
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subject, of } from 'rxjs';
import { catchError, debounceTime, switchMap, tap } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { PantryService } from '../../services/pantry.service';
import {
  PantryLocationName,
  normalizeStorageLocation,
  toPolishLocationName
} from '../../../core/utils/storage-location.util';
import { CatalogProductDto, APP_ICONS, SwipeToCloseDirective, TranslatePipe, TranslationService, compressAndConvertToJpeg, extractApiError, toCanonicalUnit } from '@granary/shared';

export type { PantryLocationName };

@Component({
  selector: 'app-catalog-browse-sheet',
  standalone: true,
  imports: [CommonModule, FormsModule, APP_ICONS, SwipeToCloseDirective, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './catalog-browse-sheet.component.html',
  styleUrl: './catalog-browse-sheet.component.scss'
})
export class CatalogBrowseSheetComponent implements OnInit {
  private readonly pantryService = inject(PantryService);
  private readonly translationService = inject(TranslationService);

  readonly preferredLocation = input<PantryLocationName | null>(null);
  closeSheet = output<void>();

  readonly categories = this.pantryService.categories;
  readonly selectedCategoryId = signal<string | null>(null);
  readonly searchQuery = signal<string>('');

  readonly products = signal<CatalogProductDto[]>([]);
  readonly isLoading = signal<boolean>(false);
  readonly isAnalyzingImage = signal<boolean>(false);

  readonly addedProductIds = signal<Set<string>>(new Set());
  readonly addedCustomProductNames = signal<Set<string>>(new Set());
  readonly isAddingCustomProduct = signal<boolean>(false);
  readonly addedCount = signal<number>(0);

  private readonly searchSubject = new Subject<string>();
  private readonly catalogLoad$ = new Subject<{ query: string; categoryId?: string }>();

  constructor() {
    this.searchSubject
      .pipe(debounceTime(300), takeUntilDestroyed())
      .subscribe(() => {
        this.loadCatalog();
      });

    this.catalogLoad$
      .pipe(
        tap(() => this.isLoading.set(true)),
        switchMap(({ query, categoryId }) =>
          this.pantryService.searchCatalog(query, categoryId).pipe(
            catchError(() => of([] as CatalogProductDto[]))
          )
        ),
        takeUntilDestroyed()
      )
      .subscribe(items => {
        this.products.set(items);
        this.isLoading.set(false);
      });
  }

  ngOnInit(): void {
    if (this.categories().length === 0) {
      this.pantryService.loadCategories();
    }
    this.loadCatalog();
  }

  onSearchInput(query: string): void {
    this.searchQuery.set(query);
    this.searchSubject.next(query);
  }

  selectCategory(categoryId: string | null): void {
    if (this.selectedCategoryId() === categoryId) return;
    this.selectedCategoryId.set(categoryId);
    this.loadCatalog();
  }

  loadCatalog(): void {
    this.catalogLoad$.next({
      query: this.searchQuery(),
      categoryId: this.selectedCategoryId() || undefined
    });
  }

  private inferLocation(categoryName?: string, suggestedLocation?: string): PantryLocationName {
    const preferred = this.preferredLocation();
    if (preferred) return preferred;

    const normalizedSuggested = normalizeStorageLocation(suggestedLocation);
    if (normalizedSuggested) return toPolishLocationName(normalizedSuggested);

    const cat = (categoryName || '').toLowerCase();
    if (cat.includes('mroż') || cat.includes('frozen')) return 'Zamrażarka';
    if (cat.includes('spiż') || cat.includes('suche') || cat.includes('pantry') || cat.includes('dry') || cat.includes('spice') || cat.includes('przypraw')) {
      return 'Spiżarnia';
    }
    return 'Lodówka';
  }

  async addProductToPantry(product: CatalogProductDto): Promise<void> {
    const loc = this.inferLocation(product.categoryName);

    const unit = toCanonicalUnit(product.defaultUnit);
    const defaultQty = unit === 'g' ? 100 : (unit === 'ml' ? 250 : 1);

    await this.pantryService.addProduct({
      name: product.name,
      catalogProductId: product.id,
      categoryName: product.categoryName || this.translationService.translate('common.other'),
      categoryImageUrl: product.categoryImageUrl ?? null,
      imageUrl: product.imageUrl || null,
      locationName: loc,
      quantity: defaultQty,
      unit,
      isCustom: false
    });

    this.addedProductIds.update(set => new Set(set).add(product.id));
    this.addedCount.update(c => c + 1);
  }

  async addCustomProduct(): Promise<void> {
    const name = this.searchQuery().trim();
    if (!name || this.isAddingCustomProduct() || this.addedCustomProductNames().has(name.toLowerCase())) return;

    this.isAddingCustomProduct.set(true);
    try {
      await this.pantryService.addProduct({
        name,
        isCustom: true,
        catalogProductId: null,
        categoryName: this.translationService.translate('common.other'),
        locationName: this.preferredLocation() ?? 'Lodówka',
        imageUrl: null,
        quantity: 1,
        unit: 'pcs',
        expiryDays: 7
      });

      this.addedCustomProductNames.update(names => new Set(names).add(name.toLowerCase()));
      this.addedCount.update(count => count + 1);
    } catch (error) {
      console.error('Nie udało się dodać własnego produktu:', error);
      alert(this.translationService.translate('catalog.addCustomError'));
    } finally {
      this.isAddingCustomProduct.set(false);
    }
  }

  // Skanowanie aparatem bezpośrenio w arkuszu katalogu
  async onPhotoCaptured(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    this.isAnalyzingImage.set(true);

    try {
      const preparedFile = await compressAndConvertToJpeg(file);

      this.pantryService.recognizeProductFromImage(preparedFile).subscribe({
        next: async (recognized) => {
          this.isAnalyzingImage.set(false);

          const loc = this.inferLocation(recognized.categoryName, recognized.suggestedLocation);

          await this.pantryService.addProduct({
            name: recognized.name,
            catalogProductId: recognized.matchedProductId ?? null,
            isCustom: !recognized.matchedProductId,
            categoryName: recognized.categoryName,
            categoryId: recognized.categoryId ?? undefined,
            locationName: loc,
            imageUrl: recognized.imageUrl,
            quantity: 1,
            unit: toCanonicalUnit(recognized.defaultUnit),
            expiryDays: recognized.estimatedExpiryDays || 7
          });

          this.addedCount.update(c => c + 1);
          input.value = '';
        },
        error: (err: unknown) => {
          this.isAnalyzingImage.set(false);
          input.value = '';
          alert(extractApiError(err, this.translationService.translate('catalog.recognizeError')));
        }
      });
    } catch {
      this.isAnalyzingImage.set(false);
      input.value = '';
      alert(this.translationService.translate('catalog.photoPrepareError'));
    }
  }
}
