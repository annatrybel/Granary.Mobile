import {
  Component,
  input,
  output,
  signal,
  computed,
  inject,
  OnInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ProductItem } from '../../../core/db/app-database';
import { ProductDetailUpdatePayload, APP_ICONS, SwipeToCloseDirective, compressAndConvertToJpeg, readFileAsDataUrl, extractApiError } from '@granary/shared';
import { PantryService } from '../../services/pantry.service';
import { TranslatePipe } from '@granary/shared';
import { TranslationService } from '@granary/shared';
import { MediaUrlPipe } from '@granary/shared';

export interface LocationOption {
  key: 'Lodówka' | 'Zamrażarka' | 'Spiżarnia';
  icon: string;
}

export interface QuickDayOption {
  days: number;
  key: string;
  label: string;
}

export interface ProductDetailSheetSavePayload extends ProductDetailUpdatePayload {
  customProductName?: string;
  categoryName?: string;
  categoryId?: string;
  customImageUrl?: string | null;
}

@Component({
  selector: 'app-product-detail-sheet',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe, MediaUrlPipe, APP_ICONS, SwipeToCloseDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './product-detail-sheet.component.html',
  styleUrl: './product-detail-sheet.component.scss'
})
export class ProductDetailSheetComponent implements OnInit {
  private readonly pantryService = inject(PantryService);
  private readonly cdr = inject(ChangeDetectorRef);
  protected readonly translationService = inject(TranslationService);

  product = input.required<ProductItem>();
  closeSheet = output<void>();
  save = output<ProductDetailSheetSavePayload>();
  deleteProduct = output<void>();

  readonly categories = this.pantryService.categories;

  readonly locationOptions: LocationOption[] = [
    { key: 'Lodówka', icon: '/icons/fridge.svg' },
    { key: 'Zamrażarka', icon: '/icons/freezer.svg' },
    { key: 'Spiżarnia', icon: '/icons/pantry.svg' }
  ];

  readonly quickDayOptions: QuickDayOption[] = [
    { days: 3, key: 'plus3Days', label: '+3 dni' },
    { days: 7, key: 'plus7Days', label: '+7 dni' },
    { days: 14, key: 'plus2Weeks', label: '+2 tyg' }
  ];

  detailName = signal<string>('');
  detailLocation = signal<'Lodówka' | 'Zamrażarka' | 'Spiżarnia'>('Lodówka');
  detailCategoryName = signal<string>('Inne');
  detailQuantity = signal<number>(1);
  detailUnit = signal<string>('szt.');
  detailExpirationDate = signal<string>('');

  detailImageUrl = signal<string | null>(null);
  isGeneratingImage = signal<boolean>(false);
  showImageActions = signal<boolean>(false);

  get isCustomProduct(): boolean {
    return this.product().isCustom;
  }

  readonly allowedUnits = computed(() => {
    if (this.isCustomProduct) {
      return ['szt.', 'g', 'ml', 'op.', 'kg', 'l'];
    }
    const base = (this.product().unit || 'szt.').toLowerCase().replace('.', '').trim();
    if (base === 'g' || base === 'kg') return ['g', 'kg'];
    if (base === 'ml' || base === 'l') return ['ml', 'l'];
    return [this.product().unit || 'szt.'];
  });

  readonly quantityStep = computed(() => {
    const u = this.detailUnit().toLowerCase().replace('.', '').trim();
    if (u === 'g' || u === 'ml') return 50;
    if (u === 'kg' || u === 'l') return 0.5;
    return 1;
  });

  readonly selectedCategory = computed(() => {
    const categoryName = this.detailCategoryName().toLowerCase();
    return this.categories().find(category => category.name.toLowerCase() === categoryName) ?? null;
  });

  readonly categoryImageUrl = computed(() => {
    const selectedCategory = this.selectedCategory();
    if (selectedCategory) return selectedCategory.imageUrl ?? null;

    return this.detailCategoryName().toLowerCase() === this.product().categoryName?.toLowerCase()
      ? this.product().categoryImageUrl ?? null
      : null;
  });

  readonly hasDisplayedImage = computed(() => !!(this.detailImageUrl() || this.categoryImageUrl()));

  readonly canSave = computed(() => !this.isCustomProduct || this.detailName().trim().length > 0);

  ngOnInit(): void {
    if (this.categories().length === 0) {
      this.pantryService.loadCategories();
    }

    const item = this.product();
    this.detailName.set(item.name || '');

    const loc = item.locationName === 'Zamrażarka'
      ? 'Zamrażarka'
      : item.locationName === 'Spiżarnia'
        ? 'Spiżarnia'
        : 'Lodówka';
    this.detailLocation.set(loc);

    this.detailCategoryName.set(item.categoryName || 'Inne');
    this.detailImageUrl.set(item.imageUrl || null);

    if (item.expirationDate) {
      this.detailExpirationDate.set(item.expirationDate);
    } else {
      const d = new Date();
      d.setDate(d.getDate() + (item.expiryDays ?? 7));
      this.detailExpirationDate.set(d.toISOString().split('T')[0]);
    }

    const rawQty = Number(item.quantity) || 1;
    const baseUnit = (item.unit || 'szt.').toLowerCase().replace('.', '').trim();

    if (baseUnit === 'g' && rawQty >= 1000) {
      this.detailQuantity.set(Math.round((rawQty / 1000) * 100) / 100);
      this.detailUnit.set('kg');
    } else if (baseUnit === 'ml' && rawQty >= 1000) {
      this.detailQuantity.set(Math.round((rawQty / 1000) * 100) / 100);
      this.detailUnit.set('l');
    } else {
      this.detailQuantity.set(rawQty);
      this.detailUnit.set(item.unit || 'szt.');
    }
  }

  changeQuantity(direction: number): void {
    const step = this.quantityStep();
    this.detailQuantity.update(q => {
      let next = q + (direction * step);

      if (q === 1 && direction > 0 && step >= 50) {
        next = step;
      }

      const min = step >= 1 ? 1 : 0.1;
      return Math.max(min, Math.round(next * 100) / 100);
    });
  }

  onQuantityInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const val = parseFloat(input.value.replace(',', '.'));
    if (!isNaN(val) && val > 0) {
      this.detailQuantity.set(val);
    }
  }

  onQuantityBlur(event: Event): void {
    const input = event.target as HTMLInputElement;
    const val = parseFloat(input.value.replace(',', '.'));
    const min = this.quantityStep() >= 1 ? 1 : 0.1;
    if (isNaN(val) || val <= 0) {
      this.detailQuantity.set(min);
      input.value = min.toString();
    } else {
      const rounded = Math.round(val * 100) / 100;
      this.detailQuantity.set(rounded);
      input.value = rounded.toString();
    }
  }

  onUnitChange(newUnit: string): void {
    const oldUnit = this.detailUnit().toLowerCase().replace('.', '').trim();
    const nextUnit = newUnit.toLowerCase().replace('.', '').trim();
    if (oldUnit === nextUnit) return;

    const currentVal = this.detailQuantity();

    if (oldUnit === 'g' && nextUnit === 'kg') {
      this.detailQuantity.set(Math.max(0.1, Math.round((currentVal / 1000) * 100) / 100));
    } else if (oldUnit === 'kg' && nextUnit === 'g') {
      this.detailQuantity.set(Math.round(currentVal * 1000));
    } else if (oldUnit === 'ml' && nextUnit === 'l') {
      this.detailQuantity.set(Math.max(0.1, Math.round((currentVal / 1000) * 100) / 100));
    } else if (oldUnit === 'l' && nextUnit === 'ml') {
      this.detailQuantity.set(Math.round(currentVal * 1000));
    }

    this.detailUnit.set(newUnit);
  }

  addDaysToExpiry(days: number): void {
    const current = this.detailExpirationDate()
      ? new Date(this.detailExpirationDate())
      : new Date();
    current.setDate(current.getDate() + days);
    this.detailExpirationDate.set(current.toISOString().split('T')[0]);
  }

  generateAiProductImage(): void {
    if (!this.isCustomProduct) return;

    const productName = (this.detailName() || this.product().name).trim();
    if (!productName) return;

    this.isGeneratingImage.set(true);

    this.pantryService.generateProductImage(productName).subscribe({
      next: (imageUrl) => {
        if (imageUrl) {
          this.detailImageUrl.set(imageUrl);
          this.showImageActions.set(false);
        } else {
          alert('API nie zwróciło adresu wygenerowanego zdjęcia.');
        }
        this.isGeneratingImage.set(false);
        this.cdr.markForCheck();
      },
      error: (err) => {
        this.isGeneratingImage.set(false);
        const msg = extractApiError(err, 'Nie udało się wygenerować zdjęcia produktu.');
        alert(msg);
        this.cdr.markForCheck();
      }
    });
  }

  removeImage(): void {
    if (!this.isCustomProduct) return;
    if (this.detailImageUrl()) this.detailImageUrl.set(null);
    this.showImageActions.set(true);
  }

  onDetailImageError(event: Event): void {
    const image = event.target as HTMLImageElement;
    if (image.dataset['imageSource'] === 'placeholder') return;

    const categoryImageUrl = this.categoryImageUrl();
    if (image.dataset['imageSource'] === 'product' && categoryImageUrl) {
      image.dataset['imageSource'] = 'category';
      image.src = categoryImageUrl;
      return;
    }
    image.dataset['imageSource'] = 'placeholder';
    image.src = '/icons/food-placeholder.svg';
    this.showImageActions.set(true);
  }

  async onImageFileChange(event: Event): Promise<void> {
    if (!this.isCustomProduct) return;

    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    try {
      const compressedFile = await compressAndConvertToJpeg(file);
      this.detailImageUrl.set(await readFileAsDataUrl(compressedFile));
      this.showImageActions.set(false);
      this.cdr.markForCheck();
    } catch (error) {
      console.error('Błąd kompresji zdjęcia w szczegółach produktu:', error);
      alert('Nie udało się przetworzyć wybranego zdjęcia.');
    } finally {
      input.value = '';
    }
  }

  onSave(): void {
    if (!this.canSave()) return;

    let finalQty = this.detailQuantity();
    const currentUnit = this.detailUnit().toLowerCase().replace('.', '').trim();
    let finalUnit = this.detailUnit();

    if (!this.isCustomProduct) {
      if (currentUnit === 'kg') {
        finalQty = Math.round(finalQty * 1000);
        finalUnit = 'g';
      } else if (currentUnit === 'l') {
        finalQty = Math.round(finalQty * 1000);
        finalUnit = 'ml';
      }
    }

    const selectedCategory = this.selectedCategory();
    const trimmedName = this.detailName().trim();
    this.save.emit({
      locationName: this.detailLocation(),
      quantity: finalQty,
      unit: finalUnit,
      expirationDate: this.detailExpirationDate(),
      customProductName: this.isCustomProduct && trimmedName ? trimmedName : undefined,
      categoryName: this.detailCategoryName(),
      categoryId: selectedCategory?.id,
      ...(selectedCategory ? { categoryImageUrl: selectedCategory.imageUrl ?? null } : {}),
      customImageUrl: this.isCustomProduct ? this.detailImageUrl() : undefined
    });
  }
}
