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
import { RecipeService } from '../../services/recipe.service';
import {
  CreateCustomRecipePayload,
  DietDto,
  RecipeDetailDto,
  CatalogProductDto,
  APP_ICONS,
  SwipeToCloseDirective,
  ConfirmModalComponent,
  TranslatePipe,
  PluralPipe,
  TranslationService,
  MediaUrlPipe,
  compressAndConvertToJpeg,
  readFileAsDataUrl,
  extractApiError,
  normalizeUnit,
  toCanonicalUnit,
} from '@granary/shared';
import { CatalogSearchBarComponent } from '../../../shared/components/catalog-search-bar/catalog-search-bar.component';

export interface FormIngredientItem {
  id: string;
  productId: string;
  name: string;
  amount: number;
  unit: string;
}

export interface FormStepItem {
  id: number;
  text: string;
}

@Component({
  selector: 'app-add-recipe-sheet',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    CatalogSearchBarComponent,
    ConfirmModalComponent,
    TranslatePipe,
    PluralPipe,
    MediaUrlPipe,
    APP_ICONS,
    SwipeToCloseDirective,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './add-recipe-sheet.component.html',
  styleUrl: './add-recipe-sheet.component.scss'
})
export class AddRecipeSheetComponent implements OnInit {
  private readonly recipeService = inject(RecipeService);
  private readonly translationService = inject(TranslationService);

  recipeToEdit = input<RecipeDetailDto | null>(null);
  closeSheet = output<void>();
  save = output<CreateCustomRecipePayload>();

  title = signal<string>('');
  servings = signal<number>(1);
  prepTimeMinutes = signal<number>(20);
  calories = signal<number | null>(null);

  diets = signal<DietDto[]>([]);
  selectedDietId = signal<string | null>(null);

  imageUrl = signal<string | null>(null);
  isGeneratingImage = signal<boolean>(false);

  readonly availableUnits: readonly string[] = ['pcs', 'g', 'kg', 'ml', 'l', 'tbsp', 'cup', 'pinch', 'pkg'];

  formatUnit(unit: string): string {
    const canonical = normalizeUnit(unit);
    return this.translationService.tryTranslate(`units.short.${canonical}`) ?? unit;
  }

  ingredients = signal<FormIngredientItem[]>([]);
  ingredientToDelete = signal<FormIngredientItem | null>(null);

  private stepIdCounter = 2;
  steps = signal<FormStepItem[]>([
    { id: 1, text: '' }
  ]);

  ngOnInit(): void {
    this.recipeService.getDiets().subscribe({
      next: (diets) => {
        this.diets.set(diets);
        if (!this.selectedDietId()) {
          const std = diets.find(d => d.code.toLowerCase() === 'standard');
          if (std) this.selectedDietId.set(std.id);
        }
      },
      error: () => this.diets.set([])
    });

    const edit = this.recipeToEdit();
    if (edit) {
      this.title.set(edit.title || '');
      this.servings.set(edit.servings || 1);
      this.prepTimeMinutes.set(edit.prepTimeMinutes || 20);
      this.calories.set(edit.calories ?? null);
      this.imageUrl.set(edit.imageUrl || null);

      const editDietId = edit.diets?.[0]?.id ?? null;
      if (editDietId) this.selectedDietId.set(editDietId);

      if (edit.ingredients && edit.ingredients.length > 0) {
        this.ingredients.set(edit.ingredients.map(i => ({
          id: 'ing_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
          productId: i.productId,
          name: i.productName,
          amount: Number(i.quantity) || 1,
          unit: toCanonicalUnit(i.unit)
        })));
      }

      if (edit.instructions) {
        const splitSteps = edit.instructions
          .split(/\r?\n/)
          .map(s => s.replace(/^\d+[\.\)]\s*/, '').trim())
          .filter(s => s.length > 0);

        if (splitSteps.length > 0) {
          this.stepIdCounter = splitSteps.length + 1;
          this.steps.set(splitSteps.map((s, idx) => ({ id: idx + 1, text: s })));
        }
      }
    }
  }

  changeServings(delta: number): void {
    this.servings.update(s => Math.max(1, s + delta));
  }

  changeTime(delta: number): void {
    this.prepTimeMinutes.update(t => Math.max(5, t + delta));
  }

  onCaloriesInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const val = input.value.trim();
    if (!val) {
      this.calories.set(null);
      return;
    }
    const parsed = parseInt(val, 10);
    this.calories.set(!isNaN(parsed) && parsed >= 0 ? parsed : null);
  }

  onSelectCatalogProduct(prod: CatalogProductDto): void {
    const existing = this.ingredients().find(i => i.productId === prod.id);

    if (existing) {
      this.ingredients.update(list =>
        list.map(item => item.id === existing.id ? { ...item, amount: item.amount + 1 } : item)
      );
    } else {
      this.ingredients.update(list => [
        ...list,
        {
          id: 'ing_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
          productId: prod.id,
          name: prod.name,
          amount: 1,
          unit: toCanonicalUnit(prod.defaultUnit)
        }
      ]);
    }
  }

  onCreateCustomProduct(name: string): void {
    const trimmed = name.trim();
    if (!trimmed) return;

    this.recipeService.createCatalogProduct(trimmed).subscribe({
      next: prod => {
        this.ingredients.update(list => [
          ...list,
          {
            id: 'ing_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
            productId: prod?.id || '',
            name: prod?.name || trimmed,
            amount: 1,
            unit: 'pcs'
          }
        ]);
      },
      error: () => {
        this.ingredients.update(list => [
          ...list,
          {
            id: 'ing_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
            productId: '',
            name: trimmed,
            amount: 1,
            unit: 'pcs'
          }
        ]);
      }
    });
  }

  askDeleteIngredient(item: FormIngredientItem): void {
    this.ingredientToDelete.set(item);
  }

  confirmDeleteIngredient(): void {
    const target = this.ingredientToDelete();
    if (target) {
      this.ingredients.update(list => list.filter(i => i.id !== target.id));
      this.ingredientToDelete.set(null);
    }
  }

  cancelDeleteIngredient(): void {
    this.ingredientToDelete.set(null);
  }

  updateIngredientAmount(id: string, amount: number): void {
    this.ingredients.update(list =>
      list.map(item => item.id === id ? { ...item, amount: Math.max(0.1, amount) } : item)
    );
  }

  updateIngredientUnit(id: string, unit: string): void {
    this.ingredients.update(list =>
      list.map(item => item.id === id ? { ...item, unit } : item)
    );
  }

  addStep(): void {
    const newId = this.stepIdCounter++;
    this.steps.update(list => [...list, { id: newId, text: '' }]);
  }

  updateStep(id: number, text: string): void {
    this.steps.update(list =>
      list.map(s => s.id === id ? { ...s, text } : s)
    );
  }

  removeStep(id: number): void {
    if (this.steps().length <= 1) {
      this.steps.set([{ id: 1, text: '' }]);
      return;
    }
    this.steps.update(list => list.filter(s => s.id !== id));
  }

  async onImageFileChange(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    try {
      const compressedFile = await compressAndConvertToJpeg(file);
      this.imageUrl.set(await readFileAsDataUrl(compressedFile));
    } catch (error) {
      console.error('Błąd kompresji zdjęcia przepisu:', error);
      alert(this.translationService.translate('addRecipe.photoProcessError'));
    } finally {
      input.value = '';
    }
  }

  generateAiImage(): void {
    const titleVal = this.title().trim();
    if (!titleVal) {
      alert(this.translationService.translate('addRecipe.enterTitleFirst'));
      return;
    }

    this.isGeneratingImage.set(true);

    this.recipeService.generateRecipeImage(titleVal).subscribe({
      next: (res) => {
        this.isGeneratingImage.set(false);
        if (res.imageUrl) {
          this.imageUrl.set(res.imageUrl);
        }
      },
      error: (err: unknown) => {
        this.isGeneratingImage.set(false);
        const msg = extractApiError(err, this.translationService.translate('addRecipe.aiImageError'));
        alert(msg);
        this.imageUrl.set('/icons/food-placeholder.svg');
      }
    });
  }

  onSubmit(): void {
    const titleVal = this.title().trim();
    if (!titleVal) return;

    const validIngredients = this.ingredients()
      .filter(i => i.name.trim().length > 0)
      .map(i => ({
        productId: i.productId || undefined,
        name: i.name.trim(),
        quantity: `${i.amount} ${i.unit}`
      }));

    const validSteps = this.steps()
      .map(s => s.text.trim())
      .filter(t => t.length > 0);

    this.save.emit({
      title: titleVal,
      dietIds: this.selectedDietId() ? [this.selectedDietId()!] : [],
      servings: this.servings(),
      prepTimeMinutes: this.prepTimeMinutes(),
      calories: this.calories() ?? undefined,
      imageUrl: this.imageUrl() || undefined,
      ingredients: validIngredients,
      steps: validSteps
    });
  }
}