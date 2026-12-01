import { Component, input, output, signal, viewChild, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { APP_ICONS, DietDto, RecipeFilters, SwipeToCloseDirective, TranslatePipe, TranslationKey } from '@granary/shared';

@Component({
  selector: 'app-recipe-filter-sheet',
  standalone: true,
  imports: [CommonModule, FormsModule, TranslatePipe, SwipeToCloseDirective, APP_ICONS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './recipe-filter-sheet.component.html',
  styleUrl: './recipe-filter-sheet.component.scss'
})
export class RecipeFilterSheetComponent implements OnInit {
  filters = input.required<RecipeFilters>();
  filteredCount = input<number>(0);
  defaultDietId = input<string | null>(null);
  diets = input<DietDto[]>([]);

  closeSheet = output<void>();
  apply = output<RecipeFilters>();
  reset = output<void>();

  private readonly sheet = viewChild(SwipeToCloseDirective);

  maxTime = signal<number | null>(null);
  sortBy = signal<'match' | 'time' | 'calories' | 'rating'>('match');
  dietId = signal<string | null>(null);

  readonly sortOptions: readonly { id: 'match' | 'time' | 'calories' | 'rating'; labelKey: TranslationKey }[] = [
    { id: 'match', labelKey: 'recipeFilters.sortMatch' },
    { id: 'time', labelKey: 'recipeFilters.sortTime' },
    { id: 'calories', labelKey: 'recipeFilters.sortCalories' },
    { id: 'rating', labelKey: 'recipeFilters.sortRating' }
  ];

  readonly timeOptions: readonly { val: number | null; labelKey: TranslationKey }[] = [
    { val: 15, labelKey: 'recipeFilters.time15' },
    { val: 30, labelKey: 'recipeFilters.time30' },
    { val: 45, labelKey: 'recipeFilters.time45' },
    { val: null, labelKey: 'recipeFilters.timeAny' }
  ];

  ngOnInit(): void {
    const f = this.filters();
    this.maxTime.set(f.maxTime);
    this.sortBy.set(f.sortBy);
    this.dietId.set(f.dietId !== undefined ? f.dietId : this.defaultDietId());
  }

  setDiet(value: string | null): void {
    this.dietId.set(value);
  }

  onReset(): void {
    this.maxTime.set(null);
    this.sortBy.set('match');
    this.dietId.set(this.defaultDietId());
    this.reset.emit();
  }

  onApply(): void {
    this.apply.emit({
      maxTime: this.maxTime(),
      sortBy: this.sortBy(),
      dietId: this.dietId()
    });
    const sheet = this.sheet();
    if (sheet) sheet.requestClose(); else this.closeSheet.emit();
  }
}