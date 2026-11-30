import {
  Component,
  output,
  signal,
  inject,
  OnInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subject } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { PantryService } from '../../services/pantry.service';
import { CatalogProductDto, APP_ICONS, SwipeToCloseDirective, TranslatePipe, TranslationService, compressAndConvertToJpeg, extractApiError } from '@granary/shared';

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
  private readonly cdr = inject(ChangeDetectorRef);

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

  constructor() {
    this.searchSubject
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed())
      .subscribe(() => {
        this.loadCatalog();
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
    this.isLoading.set(true);
    const query = this.searchQuery();
    const catId = this.selectedCategoryId() || undefined;

    this.pantryService.searchCatalog(query, catId).subscribe({
      next: (items) => {
        this.products.set(items);
        this.isLoading.set(false);
        this.cdr.markForCheck();
      },
      error: () => {
        this.isLoading.set(false);
        this.cdr.markForCheck();
      }
    });
  }

  async addProductToPantry(product: CatalogProductDto): Promise<void> {
    let loc: 'Lodówka' | 'Zamrażarka' | 'Spiżarnia' = 'Lodówka';
    const cat = (product.categoryName || '').toLowerCase();
    if (cat.includes('mroż')) loc = 'Zamrażarka';
    else if (cat.includes('spiż') || cat.includes('suche')) loc = 'Spiżarnia';

    const unit = (product.defaultUnit || 'szt.').toLowerCase().trim();
    const defaultQty = unit === 'g' ? 100 : (unit === 'ml' ? 250 : 1);

    await this.pantryService.addProduct({
      name: product.name,
      catalogProductId: product.id,
      categoryName: product.categoryName || 'Inne',
      categoryImageUrl: product.imageUrl || null,
      imageUrl: product.imageUrl || null,
      locationName: loc,
      quantity: defaultQty,
      unit: product.defaultUnit || 'szt.',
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
        category: 'ogolne',
        categoryName: 'Inne',
        locationName: 'Lodówka',
        imageUrl: null,
        quantity: 1,
        unit: 'szt.',
        expiryDays: 7
      });

      this.addedCustomProductNames.update(names => new Set(names).add(name.toLowerCase()));
      this.addedCount.update(count => count + 1);
    } catch (error) {
      console.error('Nie udało się dodać własnego produktu:', error);
      alert('Nie udało się dodać produktu. Spróbuj ponownie.');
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
    this.cdr.markForCheck();

    try {
      const preparedFile = await compressAndConvertToJpeg(file);

      this.pantryService.recognizeProductFromImage(preparedFile).subscribe({
        next: async (recognized) => {
          this.isAnalyzingImage.set(false);

          let loc: 'Lodówka' | 'Zamrażarka' | 'Spiżarnia' = 'Lodówka';
          const cat = (recognized.categoryName || '').toLowerCase();
          if (cat.includes('mroż') || recognized.suggestedLocation === 'Zamrażarka') loc = 'Zamrażarka';
          else if (cat.includes('spiż') || recognized.suggestedLocation === 'Spiżarnia') loc = 'Spiżarnia';

          await this.pantryService.addProduct({
            name: recognized.name,
            catalogProductId: recognized.matchedProductId ?? null,
            isCustom: !recognized.matchedProductId,
            category: recognized.categoryName.toLowerCase(),
            categoryName: recognized.categoryName,
            categoryId: recognized.categoryId ?? undefined,
            locationName: loc,
            imageUrl: recognized.imageUrl,
            quantity: 1,
            unit: recognized.defaultUnit || 'szt.',
            expiryDays: recognized.estimatedExpiryDays || 7
          });

          this.addedCount.update(c => c + 1);
          input.value = '';
          this.cdr.markForCheck();
        },
        error: (err: unknown) => {
          this.isAnalyzingImage.set(false);
          input.value = '';
          this.cdr.markForCheck();
          alert(extractApiError(err, 'Nie udało się rozpoznać produktu na zdjęciu.'));
        }
      });
    } catch {
      this.isAnalyzingImage.set(false);
      input.value = '';
      this.cdr.markForCheck();
      alert('Nie udało się przygotować formatu zdjęcia.');
    }
  }
}
