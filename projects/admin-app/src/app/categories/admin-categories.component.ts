import { Component, ChangeDetectionStrategy, OnInit, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { AdminModalComponent } from '../shared/components/admin-modal/admin-modal.component';
import { APP_ICONS, extractApiError, validateImageFile } from '@granary/shared';
import { AdminCategoriesService, AdminCategory } from './services/admin-categories.service';

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const PLACEHOLDER_IMAGE = '/icons/food-placeholder.svg';

@Component({
  selector: 'app-admin-categories',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, AdminModalComponent, APP_ICONS],
  templateUrl: './admin-categories.component.html',
  styleUrl: './admin-categories.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AdminCategoriesComponent implements OnInit, OnDestroy {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly categoriesService = inject(AdminCategoriesService);

  readonly placeholderImage = PLACEHOLDER_IMAGE;
  readonly categories = signal<AdminCategory[]>([]);
  readonly editedCategory = signal<AdminCategory | null>(null);
  readonly selectedFile = signal<File | null>(null);
  readonly previewUrl = signal<string | null>(null);
  readonly isLoading = signal(false);
  readonly isSaving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly editorError = signal<string | null>(null);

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
        this.errorMessage.set(extractApiError(error, 'Nie udało się pobrać kategorii.'));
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
    this.editedCategory.set(category);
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
      this.editorError.set(validationError);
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
    const update = {
      name: value.name.trim(),
      displayOrder: Number(value.displayOrder),
      imageUrl: value.imageUrl.trim() || null,
      isPantryStaple: Boolean(value.isPantryStaple)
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
        this.editorError.set(extractApiError(error, 'Nie udało się zapisać kategorii.'));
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