import { Component, ChangeDetectionStrategy, computed, inject, input, output, signal, OnInit } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AdminModalComponent } from '../../../shared/components/admin-modal/admin-modal.component';
import { AdminImagePickerComponent } from '../../../shared/components/admin-image-picker/admin-image-picker.component';
import {
  CANONICAL_UNITS,
  LanguageFlagComponent,
  TranslatePipe,
  TranslationKey,
  TranslationService,
  extractApiError,
  toCanonicalUnit,
} from '@granary/shared';
import { AdminProductsService, CatalogProductDto, CategoryDto, ProductFormValue } from '../../services/admin-products.service';

type ProductControl = 'name' | 'defaultUnit' | 'defaultShelfLifeDays' | 'categoryId';

@Component({
  selector: 'app-product-form-modal',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    AdminModalComponent,
    AdminImagePickerComponent,
    LanguageFlagComponent,
    TranslatePipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-modal
      [title]="modalTitle() | t"
      [subtitle]="modalSubtitle()"
      [maxWidth]="560"
      (close)="cancel.emit()">

      <form [formGroup]="form" (ngSubmit)="submit()" class="flex flex-col gap-4" novalidate>
        <div class="flex flex-col gap-1.5">
          <label for="product-name" class="text-xs font-bold text-neutral-700 dark:text-neutral-300">{{ 'admin.productForm.nameLabel' | t }}</label>
          <input id="product-name" type="text" formControlName="name" autocomplete="off"
                 class="h-11 px-3.5 rounded-xl border bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 text-sm outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#536500]"
                 [class.border-rose-400]="isInvalid('name')"
                 [class.border-neutral-200]="!isInvalid('name')"
                 [class.dark:border-neutral-700]="!isInvalid('name')" />
          @if (isInvalid('name')) {
            <span class="text-[11px] font-semibold text-rose-600">{{ 'admin.productForm.nameInvalid' | t }}</span>
          }
        </div>

        <div class="flex flex-col gap-1.5">
          <label for="product-category" class="text-xs font-bold text-neutral-700 dark:text-neutral-300">{{ 'admin.productForm.categoryLabel' | t }}</label>
          <select id="product-category" formControlName="categoryId"
                  class="h-11 px-3 rounded-xl border bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 text-sm outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#536500] cursor-pointer"
                  [class.border-rose-400]="isInvalid('categoryId')"
                  [class.border-neutral-200]="!isInvalid('categoryId')"
                  [class.dark:border-neutral-700]="!isInvalid('categoryId')">
            <option value="" disabled>{{ 'admin.productForm.categoryPlaceholder' | t }}</option>
            @for (category of categories(); track category.id) {
              <option [value]="category.id">{{ category.name }}</option>
            }
          </select>
          @if (isInvalid('categoryId')) {
            <span class="text-[11px] font-semibold text-rose-600">{{ 'admin.productForm.categoryRequired' | t }}</span>
          }
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div class="flex flex-col gap-1.5">
            <label for="product-unit" class="text-xs font-bold text-neutral-700 dark:text-neutral-300">{{ 'admin.productForm.unitLabel' | t }}</label>
            <select id="product-unit" formControlName="defaultUnit"
                    class="h-11 px-3 rounded-xl border bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 text-sm outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#536500] cursor-pointer"
                    [class.border-rose-400]="isInvalid('defaultUnit')"
                    [class.border-neutral-200]="!isInvalid('defaultUnit')"
                    [class.dark:border-neutral-700]="!isInvalid('defaultUnit')">
              @for (unit of unitOptions; track unit) {
                <option [value]="unit">{{ formatUnitLabel(unit) }}</option>
              }
            </select>
            @if (isInvalid('defaultUnit')) {
              <span class="text-[11px] font-semibold text-rose-600">{{ 'admin.productForm.unitInvalid' | t }}</span>
            }
          </div>

          <div class="flex flex-col gap-1.5">
            <label for="product-shelf-life" class="text-xs font-bold text-neutral-700 dark:text-neutral-300">{{ 'admin.productForm.shelfLifeLabel' | t }}</label>
            <input id="product-shelf-life" type="number" formControlName="defaultShelfLifeDays" min="1" max="3650"
                   class="h-11 px-3.5 rounded-xl border bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 text-sm outline-none focus:bg-white dark:focus:bg-neutral-900 focus:border-[#536500]"
                   [class.border-rose-400]="isInvalid('defaultShelfLifeDays')"
                   [class.border-neutral-200]="!isInvalid('defaultShelfLifeDays')"
                   [class.dark:border-neutral-700]="!isInvalid('defaultShelfLifeDays')" />
            @if (isInvalid('defaultShelfLifeDays')) {
              <span class="text-[11px] font-semibold text-rose-600">{{ 'admin.productForm.shelfLifeInvalid' | t }}</span>
            }
          </div>
        </div>

        <app-admin-image-picker
          [label]="'admin.productForm.imageLabel' | t"
          kind="product"
          [prompt]="form.controls.name.value"
          [value]="imageUrl()"
          (valueChange)="imageUrl.set($event)" />

        @if (targetLanguages().length > 0) {
          <section class="flex flex-col gap-2.5 p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-neutral-50/70 dark:bg-neutral-800/40">
            <div class="flex flex-col gap-0.5">
              <h3 class="text-xs font-extrabold text-neutral-700 dark:text-neutral-200 uppercase tracking-wider m-0">{{ 'admin.translations.sectionTitle' | t }}</h3>
              <p class="text-[11px] text-neutral-500 dark:text-neutral-400 m-0">{{ 'admin.translations.sectionHint' | t }}</p>
            </div>
            @for (lang of targetLanguages(); track lang.code) {
              <div class="flex flex-col gap-1">
                <label [for]="'product-trans-' + lang.code" class="inline-flex items-center gap-1.5 text-xs font-bold text-neutral-700 dark:text-neutral-300">
                  <app-language-flag [code]="lang.code" [fallbackEmoji]="lang.flagEmoji" />
                  <span>{{ lang.name }} ({{ lang.code }})</span>
                </label>
                <input
                  [id]="'product-trans-' + lang.code"
                  type="text"
                  maxlength="200"
                  autocomplete="off"
                  [value]="translations()[lang.code] ?? ''"
                  (input)="onTranslationInput(lang.code, $event)"
                  [placeholder]="'admin.translations.namePlaceholder' | t:{ lang: lang.name }"
                  class="h-10 px-3.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 text-sm outline-none focus:border-[#536500]" />
              </div>
            }
          </section>
        }

        @if (errorMessage()) {
          <div class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
            {{ errorMessage() }}
          </div>
        }

        <div class="flex justify-end gap-2.5 pt-2">
          <button type="button" (click)="cancel.emit()" [disabled]="isSaving()"
                  class="h-10 px-4 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 font-bold text-xs cursor-pointer disabled:opacity-50">
            {{ 'common.cancel' | t }}
          </button>
          <button type="submit" [disabled]="isSaving()"
                  class="h-10 px-5 rounded-xl bg-[#536500] hover:bg-[#435200] text-white font-bold text-xs shadow-md shadow-[#536500]/20 cursor-pointer disabled:opacity-60">
            {{ (isSaving() ? 'common.saving' : submitLabelKey()) | t }}
          </button>
        </div>
      </form>
    </app-admin-modal>
  `
})
export class ProductFormModalComponent implements OnInit {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly productsService = inject(AdminProductsService);
  private readonly translationService = inject(TranslationService);

  readonly product = input<CatalogProductDto | null>(null);
  readonly categories = input<CategoryDto[]>([]);
  readonly promoteMode = input<boolean>(false);

  readonly saved = output<CatalogProductDto>();
  readonly cancel = output<void>();

  readonly unitOptions = CANONICAL_UNITS;
  readonly isSaving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly imageUrl = signal<string | null>(null);
  readonly translations = signal<Partial<Record<string, string>>>({});
  readonly targetLanguages = computed(() =>
    this.translationService.availableLanguages().filter(l => !l.isDefault)
  );

  readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(100)]],
    defaultUnit: ['pcs', [Validators.required, Validators.maxLength(20)]],
    defaultShelfLifeDays: [7, [Validators.required, Validators.min(1), Validators.max(3650)]],
    categoryId: ['', Validators.required]
  });

  isEdit = () => this.product() !== null && !this.promoteMode();

  modalTitle(): TranslationKey {
    if (this.promoteMode()) return 'admin.productForm.titlePromote';
    return this.product() !== null ? 'admin.productForm.titleEdit' : 'admin.productForm.titleCreate';
  }

  modalSubtitle(): string {
    const product = this.product();
    if (this.promoteMode() && product) {
      return this.translationService.translate('admin.productForm.promoteSubtitle', {
        name: product.localizedName || product.name
      });
    }
    return product
      ? product.localizedName || product.name
      : this.translationService.translate('admin.productForm.createSubtitle');
  }

  submitLabelKey(): TranslationKey {
    if (this.promoteMode()) return 'admin.productForm.promoteSubmit';
    return this.isEdit() ? 'admin.common.saveChanges' : 'admin.productForm.createSubmit';
  }

  formatUnitLabel(unit: string): string {
    return this.translationService.tryTranslate(`units.${unit}`)
      ?? this.translationService.tryTranslate(`units.short.${unit}`)
      ?? unit;
  }

  ngOnInit(): void {
    const product = this.product();
    const initialTranslations: Record<string, string> = {};
    for (const lang of this.targetLanguages()) {
      initialTranslations[lang.code] = product?.translations?.[lang.code] ?? '';
    }
    this.translations.set(initialTranslations);

    if (product) {
      const normalized = toCanonicalUnit(product.defaultUnit);
      const safeUnit = (CANONICAL_UNITS as readonly string[]).includes(normalized) ? normalized : 'pcs';
      this.form.patchValue({
        name: product.name,
        defaultUnit: safeUnit,
        defaultShelfLifeDays: product.defaultShelfLifeDays ?? 7,
        categoryId: product.categoryId ?? ''
      });
      this.imageUrl.set(product.imageUrl ?? null);
    }
  }

  onTranslationInput(langCode: string, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.translations.update(current => ({ ...current, [langCode]: value }));
  }

  isInvalid(controlName: ProductControl): boolean {
    const control = this.form.controls[controlName];
    return control.invalid && (control.touched || control.dirty);
  }

  submit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = this.form.getRawValue();
    const submittedTranslations: Record<string, string | null> = {};
    for (const lang of this.targetLanguages()) {
      const trimmed = (this.translations()[lang.code] ?? '').trim();
      submittedTranslations[lang.code] = trimmed.length > 0 ? trimmed : null;
    }

    const value: ProductFormValue = {
      name: raw.name.trim(),
      imageUrl: this.imageUrl(),
      defaultUnit: raw.defaultUnit.trim() || 'pcs',
      defaultShelfLifeDays: raw.defaultShelfLifeDays,
      categoryId: raw.categoryId,
      translations: submittedTranslations
    };

    const product = this.product();
    const request$ = product
      ? this.promoteMode()
        ? this.productsService.promoteProduct(product.id, { ...value, imageUrl: this.imageUrl() ?? '' })
        : this.productsService.updateProduct(product.id, value)
      : this.productsService.createProduct(value);

    this.isSaving.set(true);
    this.errorMessage.set(null);

    request$.subscribe({
      next: (saved) => {
        this.isSaving.set(false);
        this.saved.emit(saved);
      },
      error: (err) => {
        this.isSaving.set(false);
        this.errorMessage.set(
          extractApiError(err, this.translationService.translate('admin.productForm.saveError'))
        );
      }
    });
  }
}
