import {
  Component,
  input,
  output,
  signal,
  computed,
  inject,
  OnInit,
  ChangeDetectionStrategy
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ProductItem } from '../../../core/db/app-database';
import {
  ProductDetailUpdatePayload,
  APP_ICONS,
  SwipeToCloseDirective,
  compressAndConvertToJpeg,
  readFileAsDataUrl,
  extractApiError,
  MAX_ITEM_QUANTITY,
  CANONICAL_UNITS,
  normalizeUnit,
  toCanonicalUnit,
  getQuantityStep,
  getMinQuantity,
  getMaxQuantity,
  clampQuantity,
  convertQuantityForUnitChange,
  TranslatePipe,
  TranslationKey,
  TranslationService,
  MediaUrlPipe,
} from '@granary/shared';
import { PantryService } from '../../services/pantry.service';

export interface LocationOption {
  key: 'Lodówka' | 'Zamrażarka' | 'Spiżarnia';
  labelKey: TranslationKey;
  icon: string;
}

export interface QuickDayOption {
  days: number;
  labelKey: TranslationKey;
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
  protected readonly translationService = inject(TranslationService);

  product = input.required<ProductItem>();
  closeSheet = output<void>();
  save = output<ProductDetailSheetSavePayload>();
  deleteProduct = output<void>();

  readonly categories = this.pantryService.categories;

  readonly locationOptions: readonly LocationOption[] = [
    { key: 'Lodówka', labelKey: 'inventory.locFridge', icon: '/icons/fridge.svg' },
    { key: 'Zamrażarka', labelKey: 'inventory.locFreezer', icon: '/icons/freezer.svg' },
    { key: 'Spiżarnia', labelKey: 'inventory.locPantry', icon: '/icons/pantry.svg' }
  ];

  readonly quickDayOptions: readonly QuickDayOption[] = [
    { days: 3, labelKey: 'productDetail.plus3Days' },
    { days: 7, labelKey: 'productDetail.plus7Days' },
    { days: 14, labelKey: 'productDetail.plus2Weeks' }
  ];

  detailName = signal<string>('');
  detailLocation = signal<'Lodówka' | 'Zamrażarka' | 'Spiżarnia'>('Lodówka');
  detailCategoryName = signal<string>('');
  detailQuantity = signal<number>(1);
  detailUnit = signal<string>('pcs');
  detailExpirationDate = signal<string>('');

  detailImageUrl = signal<string | null>(null);
  isGeneratingImage = signal<boolean>(false);
  showImageActions = signal<boolean>(false);

  get isCustomProduct(): boolean {
    return this.product().isCustom;
  }

  readonly allowedUnits = computed<readonly string[]>(() => {
    if (this.isCustomProduct) {
      return CANONICAL_UNITS;
    }
    const base = normalizeUnit(this.product().unit);
    if (base === 'g' || base === 'kg') return ['g', 'kg'];
    if (base === 'ml' || base === 'l') return ['ml', 'l'];
    return [toCanonicalUnit(this.product().unit)];
  });

  formatUnitOption(unit: string): string {
    const canonical = normalizeUnit(unit);
    return this.translationService.tryTranslate(`units.${canonical}`) ?? unit;
  }

  formatUnitShort(unit: string): string {
    const canonical = normalizeUnit(unit);
    return this.translationService.tryTranslate(`units.short.${canonical}`) ?? unit;
  }

  readonly quantityStep = computed(() => getQuantityStep(this.detailUnit()));
  readonly maxQuantity = computed(() => getMaxQuantity(this.detailUnit(), !this.isCustomProduct));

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

    this.detailCategoryName.set(item.categoryName || this.translationService.translate('common.other'));
    this.detailImageUrl.set(item.imageUrl || null);

    if (item.expirationDate) {
      this.detailExpirationDate.set(item.expirationDate);
    } else {
      const d = new Date();
      d.setDate(d.getDate() + (item.expiryDays ?? 7));
      this.detailExpirationDate.set(d.toISOString().split('T')[0]);
    }

    const rawQty = Number(item.quantity) || 1;
    const baseUnit = normalizeUnit(item.unit);

    if (baseUnit === 'g' && rawQty >= 1000) {
      this.detailQuantity.set(Math.round((rawQty / 1000) * 100) / 100);
      this.detailUnit.set('kg');
    } else if (baseUnit === 'ml' && rawQty >= 1000) {
      this.detailQuantity.set(Math.round((rawQty / 1000) * 100) / 100);
      this.detailUnit.set('l');
    } else {
      this.detailQuantity.set(rawQty);
      this.detailUnit.set(toCanonicalUnit(item.unit));
    }
  }

  changeQuantity(direction: number): void {
    const step = this.quantityStep();
    const min = getMinQuantity(this.detailUnit());
    const max = this.maxQuantity();
    this.detailQuantity.update(q => {
      let next = q + (direction * step);

      if (q === 1 && direction > 0 && step >= 50) {
        next = step;
      }

      return clampQuantity(next, min, max);
    });
  }

  onQuantityInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const val = parseFloat(input.value.replace(',', '.'));
    if (!isNaN(val) && val > 0) {
      const clamped = Math.min(this.maxQuantity(), val);
      this.detailQuantity.set(clamped);
    }
  }

  onQuantityBlur(event: Event): void {
    const input = event.target as HTMLInputElement;
    const val = parseFloat(input.value.replace(',', '.'));
    const min = getMinQuantity(this.detailUnit());
    const max = this.maxQuantity();
    const clamped = !isNaN(val) && val > 0 ? clampQuantity(val, min, max) : min;
    this.detailQuantity.set(clamped);
    input.value = clamped.toString();
  }

  onUnitChange(newUnit: string): void {
    const oldUnit = this.detailUnit();
    if (normalizeUnit(oldUnit) === normalizeUnit(newUnit)) return;

    const converted = convertQuantityForUnitChange(
      this.detailQuantity(),
      oldUnit,
      newUnit,
      !this.isCustomProduct
    );
    this.detailQuantity.set(converted);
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
          alert(this.translationService.translate('productDetail.aiImageNoUrl'));
        }
        this.isGeneratingImage.set(false);
      },
      error: (err) => {
        this.isGeneratingImage.set(false);
        const msg = extractApiError(err, this.translationService.translate('productDetail.aiImageError'));
        alert(msg);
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
    } catch (error) {
      console.error('Błąd kompresji zdjęcia w szczegółach produktu:', error);
      alert(this.translationService.translate('productDetail.photoProcessError'));
    } finally {
      input.value = '';
    }
  }

  onSave(): void {
    if (!this.canSave()) return;

    let finalQty = this.detailQuantity();
    const currentUnit = normalizeUnit(this.detailUnit());
    let finalUnit = this.detailUnit();

    if (!this.isCustomProduct) {
      if (currentUnit === 'kg') {
        finalQty = clampQuantity(Math.round(finalQty * 1000), 1, MAX_ITEM_QUANTITY);
        finalUnit = 'g';
      } else if (currentUnit === 'l') {
        finalQty = clampQuantity(Math.round(finalQty * 1000), 1, MAX_ITEM_QUANTITY);
        finalUnit = 'ml';
      } else {
        finalQty = clampQuantity(finalQty, getMinQuantity(finalUnit), MAX_ITEM_QUANTITY);
      }
    } else {
      finalQty = clampQuantity(finalQty, getMinQuantity(finalUnit), MAX_ITEM_QUANTITY);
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
