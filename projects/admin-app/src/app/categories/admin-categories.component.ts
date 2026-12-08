import { Component, ChangeDetectionStrategy, OnInit, OnDestroy, computed, effect, inject, signal, untracked } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AdminModalComponent } from '../shared/components/admin-modal/admin-modal.component';
import { AdminSearchBarComponent } from '../shared/components/admin-search-bar/admin-search-bar.component';
import {
  APP_ICONS,
  ConfirmModalComponent,
  IMAGE_FILE_ACCEPT,
  LanguageFlagComponent,
  TranslatePipe,
  TranslationService,
  extractApiError,
  validateImageFile,
} from '@granary/shared';
import { AdminCategoriesService, AdminCategory, AdminCategoryUpdate } from './services/admin-categories.service';
import { buildPagesList, formatDisplayRange } from '../shared/utils/pagination.util';

const PLACEHOLDER_IMAGE = '/icons/food-placeholder.svg';

@Component({
  selector: 'app-admin-categories',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    AdminModalComponent,
    AdminSearchBarComponent,
    ConfirmModalComponent,
    LanguageFlagComponent,
    TranslatePipe,
    APP_ICONS,
  ],
  templateUrl: './admin-categories.component.html',
  styleUrl: './admin-categories.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AdminCategoriesComponent implements OnInit, OnDestroy {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly categoriesService = inject(AdminCategoriesService);
  private readonly translationService = inject(TranslationService);

  readonly placeholderImage = PLACEHOLDER_IMAGE;
  readonly acceptedImageTypes = IMAGE_FILE_ACCEPT;
  readonly categories = signal<AdminCategory[]>([]);
  readonly totalCount = signal(0);
  readonly pageNumber = signal(1);
  readonly pageSize = signal(10);
  readonly searchQuery = signal('');

  readonly editedCategory = signal<AdminCategory | null | undefined>(undefined);
  readonly categoryToDelete = signal<AdminCategory | null>(null);
  readonly selectedFile = signal<File | null>(null);
  readonly previewUrl = signal<string | null>(null);
  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly editorError = signal<string | null>(null);
  readonly translations = signal<Partial<Record<string, string>>>({});
  readonly targetLanguages = computed(() =>
    this.translationService.availableLanguages().filter(l => !l.isDefault)
  );

  readonly totalPages = computed(() => Math.ceil(this.totalCount() / this.pageSize()) || 1);
  readonly displayRange = computed(() => {
    this.translationService.currentLang();
    return formatDisplayRange(this.pageNumber(), this.pageSize(), this.totalCount(), this.translationService);
  });
  readonly pagesList = computed<(number | string)[]>(() => buildPagesList(this.pageNumber(), this.totalPages()));

  readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(100)]],
    displayOrder: [0, [Validators.required, Validators.min(0), Validators.pattern(/^\d+$/)]],
    imageUrl: [
      '',
      [
        Validators.maxLength(500),
        Validators.pattern(/^$|^https:\/\/\S+$|^\/(?:icons|uploads)\/(?!.*\.\.)[a-zA-Z0-9._/-]+$/i),
      ],
    ],
    isPantryStaple: [false]
  });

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
      });
    });
  }

  ngOnInit(): void {
    this.loadCategories();
  }

  ngOnDestroy(): void {
    this.revokePreviewUrl();
  }

  getDisplayName(category: AdminCategory): string {
    if (category.localizedName) return category.localizedName;
    const lang = this.translationService.currentLang();
    if (lang !== 'pl' && category.translations?.[lang]) {
      return category.translations[lang];
    }
    return category.name;
  }

  isCreateMode(): boolean {
    return this.editedCategory() === null;
  }

  loadCategories(): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.categoriesService
      .getCategories(this.pageNumber(), this.pageSize(), this.searchQuery().trim())
      .subscribe({
        next: (result) => {
          const items = Array.isArray(result) ? result : (result.items ?? []);
          const total = Array.isArray(result) ? result.length : (result.totalCount ?? items.length);
          this.categories.set(items);
          this.totalCount.set(total);
          this.isLoading.set(false);
        },
        error: (error) => {
          this.errorMessage.set(
            extractApiError(error, this.translationService.translate('admin.categories.loadError'))
          );
          this.isLoading.set(false);
        }
      });
  }

  onSearch(): void {
    this.pageNumber.set(1);
    this.loadCategories();
  }

  goToPage(page: number | string): void {
    if (typeof page === 'number' && page !== this.pageNumber() && page >= 1 && page <= this.totalPages()) {
      this.pageNumber.set(page);
      this.loadCategories();
    }
  }

  nextPage(): void {
    this.goToPage(this.pageNumber() + 1);
  }

  prevPage(): void {
    this.goToPage(this.pageNumber() - 1);
  }

  openCreateCategory(): void {
    this.editorError.set(null);
    this.selectedFile.set(null);
    this.revokePreviewUrl();
    this.form.reset({
      name: '',
      displayOrder: this.totalCount() + 1,
      imageUrl: '',
      isPantryStaple: false
    });
    const initialTranslations: Record<string, string> = {};
    for (const lang of this.targetLanguages()) {
      initialTranslations[lang.code] = '';
    }
    this.translations.set(initialTranslations);
    this.editedCategory.set(null);
  }

  editCategory(category: AdminCategory): void {
    this.editorError.set(null);
    this.selectedFile.set(null);
    this.revokePreviewUrl();
    this.form.reset({
      name: category.name,
      displayOrder: category.displayOrder,
      imageUrl: category.imageUrl ?? '',
      isPantryStaple: category.isPantryStaple ?? false
    });
    const initialTranslations: Record<string, string> = {};
    for (const lang of this.targetLanguages()) {
      initialTranslations[lang.code] = category.translations?.[lang.code] ?? '';
    }
    this.translations.set(initialTranslations);
    this.editedCategory.set(category);
  }

  onTranslationInput(langCode: string, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.translations.update(current => ({ ...current, [langCode]: value }));
  }

  closeEditor(): void {
    if (this.isSaving()) return;
    this.revokePreviewUrl();
    this.selectedFile.set(null);
    this.editedCategory.set(undefined);
  }

  previewImageUrl(): string {
    return this.previewUrl() || this.form.controls.imageUrl.value || PLACEHOLDER_IMAGE;
  }

  onImageUrlChange(): void {
    this.editorError.set(null);
    if (!this.selectedFile()) return;
    this.selectedFile.set(null);
    this.revokePreviewUrl();
  }

  onFileChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (!file) return;

    const validationError = validateImageFile(file);
    if (validationError) {
      this.editorError.set(
        validationError.kind === 'invalidType'
          ? this.translationService.translate('admin.imagePicker.invalidType')
          : this.translationService.translate('admin.imagePicker.fileTooLarge', { maxMb: validationError.maxMb })
      );
      return;
    }

    this.editorError.set(null);
    this.form.controls.imageUrl.setValue('');
    this.form.controls.imageUrl.markAsUntouched();
    this.revokePreviewUrl();
    this.selectedFile.set(file);
    this.previewUrl.set(URL.createObjectURL(file));
  }

  saveCategory(): void {
    const category = this.editedCategory();
    if (category === undefined || this.isSaving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const value = this.form.getRawValue();
    const submittedTranslations: Record<string, string | null> = {};
    for (const lang of this.targetLanguages()) {
      const trimmed = (this.translations()[lang.code] ?? '').trim();
      submittedTranslations[lang.code] = trimmed.length > 0 ? trimmed : null;
    }

    const payload: AdminCategoryUpdate = {
      name: value.name.trim(),
      displayOrder: Number(value.displayOrder),
      imageUrl: value.imageUrl.trim() || null,
      isPantryStaple: Boolean(value.isPantryStaple),
      translations: submittedTranslations
    };

    this.isSaving.set(true);
    this.editorError.set(null);

    const file = this.selectedFile();
    const request = category === null
      ? (file
          ? this.categoriesService.createCategoryWithFile(payload, file)
          : this.categoriesService.createCategory(payload))
      : (file
          ? this.categoriesService.updateCategoryWithFile(category.id, payload, file)
          : this.categoriesService.updateCategory(category.id, payload));

    request.subscribe({
      next: () => {
        this.isSaving.set(false);
        this.closeEditor();
        this.loadCategories();
      },
      error: (error) => {
        this.editorError.set(
          extractApiError(error, this.translationService.translate('admin.categories.saveError'))
        );
        this.isSaving.set(false);
      }
    });
  }

  askDeleteCategory(category: AdminCategory): void {
    this.categoryToDelete.set(category);
  }

  cancelDelete(): void {
    this.categoryToDelete.set(null);
  }

  confirmDelete(): void {
    const target = this.categoryToDelete();
    if (!target) return;

    this.categoriesService.deleteCategory(target.id).subscribe({
      next: () => {
        this.categoryToDelete.set(null);
        if (this.categories().length === 1 && this.pageNumber() > 1) {
          this.pageNumber.update(p => p - 1);
        }
        this.loadCategories();
      },
      error: (error) => {
        this.categoryToDelete.set(null);
        this.errorMessage.set(
          extractApiError(error, this.translationService.translate('admin.categories.deleteError'))
        );
      }
    });
  }

  isNameInvalid(): boolean {
    return this.form.controls.name.invalid && this.form.controls.name.touched;
  }

  onImageError(event: Event): void {
    const image = event.target as HTMLImageElement;
    image.onerror = null;
    image.src = PLACEHOLDER_IMAGE;
  }

  onPreviewError(event: Event): void {
    const image = event.target as HTMLImageElement;
    if (image.src.endsWith(PLACEHOLDER_IMAGE)) return;
    image.src = PLACEHOLDER_IMAGE;
  }

  private revokePreviewUrl(): void {
    const previewUrl = this.previewUrl();
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    this.previewUrl.set(null);
  }
}