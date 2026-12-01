import { Component, ChangeDetectionStrategy, OnInit, OnDestroy, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AdminModalComponent } from '../shared/components/admin-modal/admin-modal.component';
import {
  APP_ICONS,
  LanguageFlagComponent,
  TranslatePipe,
  TranslationService,
  extractApiError,
  validateImageFile,
} from '@granary/shared';
import { AdminCategoriesService, AdminCategory, AdminCategoryUpdate } from './services/admin-categories.service';

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const PLACEHOLDER_IMAGE = '/icons/food-placeholder.svg';

@Component({
  selector: 'app-admin-categories',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    AdminModalComponent,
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
  readonly categories = signal<AdminCategory[]>([]);
  readonly editedCategory = signal<AdminCategory | null>(null);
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

  ngOnInit(): void {
    this.loadCategories();
  }

  ngOnDestroy(): void {
    this.revokePreviewUrl();
  }

  loadCategories(): void {
    this.isLoading.set(true);
    this.errorMessage.set(null);
    this.categoriesService.getCategories().subscribe({
      next: (categories) => {
        this.categories.set([...categories].sort((a, b) => a.displayOrder - b.displayOrder));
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
    this.editedCategory.set(null);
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

    const validationError = validateImageFile(file, MAX_FILE_SIZE_BYTES);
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
    if (!category || this.isSaving()) return;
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

    const update: AdminCategoryUpdate = {
      name: value.name.trim(),
      displayOrder: Number(value.displayOrder),
      imageUrl: value.imageUrl.trim() || null,
      isPantryStaple: Boolean(value.isPantryStaple),
      translations: submittedTranslations
    };

    this.isSaving.set(true);
    this.editorError.set(null);
    const request = this.selectedFile()
      ? this.categoriesService.updateCategoryWithFile(category.id, update, this.selectedFile()!)
      : this.categoriesService.updateCategory(category.id, update);

    request.subscribe({
      next: (updated) => {
        this.categories.update((items) =>
          items
            .map((item) => (item.id === updated.id ? updated : item))
            .sort((a, b) => a.displayOrder - b.displayOrder)
        );
        this.isSaving.set(false);
        this.closeEditor();
      },
      error: (error) => {
        this.editorError.set(
          extractApiError(error, this.translationService.translate('admin.categories.saveError'))
        );
        this.isSaving.set(false);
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