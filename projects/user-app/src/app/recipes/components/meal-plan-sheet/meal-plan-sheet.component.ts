import {
  Component,
  ChangeDetectionStrategy,
  OnInit,
  OnDestroy,
  inject,
  input,
  output,
  signal,
  computed,
  viewChild
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import {
  APP_ICONS,
  DietDto,
  SwipeToCloseDirective,
  TranslatePipe,
  TranslationKey,
  TranslationService,
  extractApiError
} from '@granary/shared';
import { MealPlanDto, RecipeService } from '../../services/recipe.service';

@Component({
  selector: 'app-meal-plan-sheet',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe, SwipeToCloseDirective, APP_ICONS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './meal-plan-sheet.component.html',
  styleUrl: './meal-plan-sheet.component.scss'
})
export class MealPlanSheetComponent implements OnInit, OnDestroy {
  private readonly recipeService = inject(RecipeService);
  private readonly translationService = inject(TranslationService);

  diets = input<DietDto[]>([]);
  initialDietId = input<string | null>(null);
  initialMaxTime = input<number | null>(null);

  closeSheet = output<void>();
  selectRecipe = output<string>();

  private readonly sheet = viewChild(SwipeToCloseDirective);
  private requestSub?: Subscription;

  readonly caloriePresets: readonly number[] = [1500, 2000, 2500, 3000];
  readonly timeOptions: readonly { val: number | null; labelKey: TranslationKey }[] = [
    { val: 15, labelKey: 'recipeFilters.time15' },
    { val: 30, labelKey: 'recipeFilters.time30' },
    { val: 45, labelKey: 'recipeFilters.time45' },
    { val: null, labelKey: 'recipeFilters.timeAny' }
  ];

  readonly maxCalories = signal<number>(2000);
  readonly dietId = signal<string | null>(null);
  readonly maxTime = signal<number | null>(null);

  readonly isLoading = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);
  readonly plan = signal<MealPlanDto | null>(null);

  readonly caloriesProgress = computed(() => {
    const p = this.plan();
    if (!p || p.maxCalories <= 0) return 0;
    return Math.min(100, Math.round((p.totalCalories / p.maxCalories) * 100));
  });

  ngOnInit(): void {
    this.dietId.set(this.initialDietId());
    this.maxTime.set(this.initialMaxTime());
    this.generate();
  }

  ngOnDestroy(): void {
    this.requestSub?.unsubscribe();
  }

  setCaloriePreset(kcal: number): void {
    this.maxCalories.set(kcal);
    this.generate();
  }

  generate(): void {
    const kcal = Number(this.maxCalories());
    if (!Number.isFinite(kcal) || kcal < 100) {
      this.errorMessage.set(this.translationService.translate('mealPlan.invalidCalories'));
      return;
    }

    this.requestSub?.unsubscribe();
    this.isLoading.set(true);
    this.errorMessage.set(null);

    this.requestSub = this.recipeService.generateMealPlan({
      maxCalories: Math.round(kcal),
      dietId: this.dietId(),
      maxTime: this.maxTime()
    }).subscribe({
      next: result => {
        this.plan.set(result);
        this.isLoading.set(false);
      },
      error: (err: unknown) => {
        this.errorMessage.set(extractApiError(err, this.translationService.translate('mealPlan.loadError')));
        this.isLoading.set(false);
      }
    });
  }

  openRecipe(recipeId: string): void {
    this.selectRecipe.emit(recipeId);
    const sheet = this.sheet();
    if (sheet) sheet.requestClose();
    else this.closeSheet.emit();
  }
}
