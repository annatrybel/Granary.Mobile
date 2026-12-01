import { Component, ChangeDetectionStrategy, computed, inject, input, output, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, FormGroup, NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  APP_ICONS,
  DietDto,
  LanguageFlagComponent,
  AdminRecipeEdit,
  AdminRecipeEditPayload,
  AdminRecipeIngredient,
  AdminRecipeTranslation,
  TranslatePipe,
  TranslationKey,
  TranslationService,
  extractApiError,
  toCanonicalUnit,
} from '@granary/shared';
import { AdminModalComponent } from '../../../shared/components/admin-modal/admin-modal.component';
import { AdminImagePickerComponent } from '../../../shared/components/admin-image-picker/admin-image-picker.component';
import { AdminProductPickerComponent } from '../../../shared/components/admin-product-picker/admin-product-picker.component';
import { AdminProductsService, CatalogProductDto, CategoryDto } from '../../../products/services/admin-products.service';
import { AdminRecipesService } from '../../services/admin-recipes.service';

const UNIT_SUGGESTIONS: readonly { readonly code: string; readonly labelKey: TranslationKey }[] = [
  { code: 'pcs', labelKey: 'units.pcs' },
  { code: 'g', labelKey: 'units.g' },
  { code: 'kg', labelKey: 'units.kg' },
  { code: 'ml', labelKey: 'units.ml' },
  { code: 'l', labelKey: 'units.l' },
  { code: 'tbsp', labelKey: 'units.tbsp' },
  { code: 'tsp', labelKey: 'units.tsp' },
  { code: 'cup', labelKey: 'units.cup' },
  { code: 'pinch', labelKey: 'units.pinch' },
  { code: 'pkg', labelKey: 'units.pkg' },
];

type IngredientGroup = FormGroup<{
  productId: FormControl<string>;
  productName: FormControl<string>;
  quantity: FormControl<number>;
  unit: FormControl<string>;
  isOptional: FormControl<boolean>;
}>;

@Component({
  selector: 'app-recipe-form-modal',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    AdminModalComponent,
    AdminImagePickerComponent,
    AdminProductPickerComponent,
    LanguageFlagComponent,
    TranslatePipe,
    APP_ICONS
  ],
  templateUrl: './recipe-form-modal.component.html',
  styleUrl: './recipe-form-modal.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class RecipeFormModalComponent implements OnInit {
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly recipesService = inject(AdminRecipesService);
  private readonly adminProductsService = inject(AdminProductsService);
  private readonly translationService = inject(TranslationService);

  private recipeLoadedWithoutDiets = false;

  readonly recipeId = input<string | null>(null);
  readonly saved = output<void>();
  readonly cancel = output<void>();

  readonly units = UNIT_SUGGESTIONS;
  readonly diets = signal<DietDto[]>([]);
  readonly selectedDietIds = signal<string[]>([]);

  readonly isLoading = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly isSaving = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly ingredientNotice = signal<string | null>(null);
  readonly imageUrl = signal<string | null>(null);

  readonly quickAddProductName = signal<string | null>(null);
  readonly quickAddCategoryId = signal<string>('');
  readonly quickAddUnit = signal<string>('g');
  readonly quickAddError = signal<string | null>(null);
  readonly isSavingQuickProduct = signal(false);
  readonly catalogCategories = signal<CategoryDto[]>([]);
  readonly targetLanguages = computed(() =>
    this.translationService.availableLanguages().filter(l => !l.isDefault)
  );
  readonly recipeTranslations = signal<Record<string, { title: string; stepsText: string }>>({});

  readonly form = this.fb.group({
    title: ['', [Validators.required, Validators.maxLength(200)]],
    servings: [1, [Validators.required, Validators.min(1), Validators.max(100)]],
    prepTimeMinutes: [15, [Validators.required, Validators.min(1), Validators.max(1440)]],
    calories: this.fb.control<number | null>(null, [Validators.min(0), Validators.max(10000)]),
    steps: this.fb.array<FormControl<string>>([]),
    ingredients: this.fb.array<IngredientGroup>([])
  });

  get steps() { return this.form.controls.steps; }
  get ingredients() { return this.form.controls.ingredients; }

  isEdit = () => this.recipeId() !== null;

  ngOnInit(): void {
    const id = this.recipeId();

    this.recipesService.getDiets().subscribe({
      next: (diets: DietDto[]) => {
        this.diets.set(diets);
        if (id === null || this.recipeLoadedWithoutDiets) {
          this.applyDefaultStandardDiet(diets);
        }
      },
      error: () => this.diets.set([])
    });

    if (id === null) {
      this.initEmptyTranslations();
      this.addStep();
      return;
    }

    this.isLoading.set(true);
    this.recipesService.getRecipeForEdit(id).subscribe({
      next: (recipe: AdminRecipeEdit) => {
        this.populate(recipe);

        if (recipe.dietIds && recipe.dietIds.length > 0) {
          this.selectedDietIds.set(recipe.dietIds);
        } else {
          this.recipeLoadedWithoutDiets = true;
          this.applyDefaultStandardDiet(this.diets());
        }

        this.isLoading.set(false);
      },
      error: (err: unknown) => {
        this.loadError.set(
          extractApiError(err, this.translationService.translate('admin.recipeForm.loadError'))
        );
        this.isLoading.set(false);
      }
    });
  }

  isInvalid(control: { invalid: boolean; touched: boolean; dirty: boolean }): boolean {
    return control.invalid && (control.touched || control.dirty);
  }

  toggleDiet(dietId: string): void {
    const standardDiet = this.diets().find(d => d.code.toLowerCase() === 'standard');
    const isClickingStandard = standardDiet?.id === dietId;

    this.selectedDietIds.update(current => {
      const alreadySelected = current.includes(dietId);

      if (isClickingStandard) {
        if (alreadySelected) {
          return current.length === 1 ? current : current.filter(id => id !== dietId);
        }
        return [dietId];
      } else {
        let updated = alreadySelected
          ? current.filter(id => id !== dietId)
          : [...current, dietId];

        if (standardDiet) {
          updated = updated.filter(id => id !== standardDiet.id);
        }

        if (updated.length === 0 && standardDiet) {
          return [standardDiet.id];
        }

        return updated;
      }
    });
  }

  addIngredient(product: CatalogProductDto): void {
    if (this.ingredients.controls.some(g => g.controls.productId.value === product.id)) {
      this.ingredientNotice.set(
        this.translationService.translate('admin.recipeForm.duplicateIngredient', { name: product.name })
      );
      return;
    }

    this.ingredientNotice.set(null);
    this.ingredients.push(this.createIngredient({
      productId: product.id,
      productName: product.name,
      quantity: 1,
      unit: toCanonicalUnit(product.defaultUnit),
      isOptional: false
    }));
  }

  removeIngredient(index: number): void {
    this.ingredientNotice.set(null);
    this.ingredients.removeAt(index);
  }

  addStep(): void {
    this.steps.push(this.createStep(''));
  }

  removeStep(index: number): void {
    this.steps.removeAt(index);
  }

  openQuickAddProduct(searchedName: string): void {
    this.quickAddProductName.set(searchedName);
    this.quickAddError.set(null);

    if (this.catalogCategories().length === 0) {
      this.adminProductsService.getCategories().subscribe({
        next: (list) => {
          const categories = Array.isArray(list) ? list : [];
          this.catalogCategories.set(categories);
          if (categories.length > 0 && !this.quickAddCategoryId()) {
            this.quickAddCategoryId.set(categories[0].id);
          }
        },
        error: () => this.catalogCategories.set([])
      });
    }
  }

  closeQuickAdd(): void {
    this.quickAddProductName.set(null);
    this.quickAddError.set(null);
  }

  saveQuickProduct(): void {
    const name = this.quickAddProductName()?.trim();
    const categoryId = this.quickAddCategoryId();
    const unit = this.quickAddUnit();

    if (!name) {
      this.quickAddError.set(this.translationService.translate('admin.recipeForm.quickAddNameRequired'));
      return;
    }
    if (!categoryId) {
      this.quickAddError.set(this.translationService.translate('admin.recipeForm.quickAddCategoryRequired'));
      return;
    }

    this.isSavingQuickProduct.set(true);
    this.quickAddError.set(null);

    this.adminProductsService.createProduct({
      name,
      categoryId,
      defaultUnit: unit,
      defaultShelfLifeDays: 7,
      imageUrl: null
    }).subscribe({
      next: (created: CatalogProductDto) => {
        this.isSavingQuickProduct.set(false);
        this.closeQuickAdd();

        this.addIngredient(created);
      },
      error: (err: unknown) => {
        this.isSavingQuickProduct.set(false);
        this.quickAddError.set(
          extractApiError(err, this.translationService.translate('admin.recipeForm.quickAddError'))
        );
      }
    });
  }

  submit(): void {
    const filledSteps = this.steps.value.map(s => s.trim()).filter(s => s.length > 0);

    this.form.markAllAsTouched();
    if (this.form.invalid) return;

    if (this.ingredients.length === 0) {
      this.errorMessage.set(this.translationService.translate('admin.recipeForm.ingredientsRequired'));
      return;
    }

    if (filledSteps.length === 0) {
      this.errorMessage.set(this.translationService.translate('admin.recipeForm.stepsRequired'));
      return;
    }

    let finalDietIds = this.selectedDietIds();
    if (finalDietIds.length === 0) {
      const standardDiet = this.diets().find(d => d.code.toLowerCase() === 'standard');
      if (standardDiet) {
        finalDietIds = [standardDiet.id];
      }
    }

    const raw = this.form.getRawValue();
    this.isSaving.set(true);
    this.errorMessage.set(null);

    const submittedTranslations: Record<string, AdminRecipeTranslation> = {};
    for (const lang of this.targetLanguages()) {
      const entry = this.recipeTranslations()[lang.code];
      const title = (entry?.title ?? '').trim();
      const steps = (entry?.stepsText ?? '')
        .split('\n')
        .map(line => line.trim())
        .filter(line => line.length > 0);
      submittedTranslations[lang.code] = { title, steps };
    }

    const payload: AdminRecipeEditPayload = {
      title: raw.title.trim(),
      imageUrl: this.imageUrl(),
      servings: raw.servings,
      prepTimeMinutes: raw.prepTimeMinutes,
      calories: raw.calories,
      dietIds: finalDietIds,
      steps: filledSteps,
      ingredients: raw.ingredients.map(i => ({ ...i, unit: toCanonicalUnit(i.unit) })),
      translations: submittedTranslations
    };

    const id = this.recipeId();
    const request$ = id === null
      ? this.recipesService.createRecipe(payload)
      : this.recipesService.updateRecipe(id, payload);

    request$.subscribe({
      next: () => {
        this.isSaving.set(false);
        this.saved.emit();
      },
      error: (err: unknown) => {
        this.isSaving.set(false);
        this.errorMessage.set(
          extractApiError(err, this.translationService.translate('admin.recipeForm.saveError'))
        );
      }
    });
  }

  onTranslationTitleInput(langCode: string, event: Event): void {
    const title = (event.target as HTMLInputElement).value;
    this.recipeTranslations.update(current => ({
      ...current,
      [langCode]: {
        title,
        stepsText: current[langCode]?.stepsText ?? ''
      }
    }));
  }

  onTranslationStepsInput(langCode: string, event: Event): void {
    const stepsText = (event.target as HTMLTextAreaElement).value;
    this.recipeTranslations.update(current => ({
      ...current,
      [langCode]: {
        title: current[langCode]?.title ?? '',
        stepsText
      }
    }));
  }

  private initEmptyTranslations(): void {
    const empty: Record<string, { title: string; stepsText: string }> = {};
    for (const lang of this.targetLanguages()) {
      empty[lang.code] = { title: '', stepsText: '' };
    }
    this.recipeTranslations.set(empty);
  }

  private applyDefaultStandardDiet(diets: DietDto[]): void {
    const standard = diets.find(d => d.code.toLowerCase() === 'standard');
    if (standard && this.selectedDietIds().length === 0) {
      this.selectedDietIds.set([standard.id]);
    }
  }

  private populate(recipe: AdminRecipeEdit): void {
    this.form.patchValue({
      title: recipe.title,
      servings: recipe.servings,
      prepTimeMinutes: recipe.prepTimeMinutes,
      calories: recipe.calories
    });
    this.imageUrl.set(recipe.imageUrl);

    const mapped: Record<string, { title: string; stepsText: string }> = {};
    for (const lang of this.targetLanguages()) {
      const existing = recipe.translations?.[lang.code];
      mapped[lang.code] = {
        title: existing?.title ?? '',
        stepsText: existing?.steps?.join('\n') ?? ''
      };
    }
    this.recipeTranslations.set(mapped);

    recipe.steps.forEach((step: string) => this.steps.push(this.createStep(step)));
    recipe.ingredients.forEach((ingredient: AdminRecipeIngredient) => this.ingredients.push(this.createIngredient(ingredient)));
  }

  private createStep(text: string): FormControl<string> {
    return this.fb.control(text);
  }

  private createIngredient(value: AdminRecipeIngredient): IngredientGroup {
    return this.fb.group({
      productId: [value.productId],
      productName: [value.productName],
      quantity: [value.quantity, [Validators.required, Validators.min(0.01)]],
      unit: [toCanonicalUnit(value.unit), [Validators.required, Validators.maxLength(20)]],
      isOptional: [value.isOptional]
    });
  }
}