import { Component, input, output, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { SearchBarComponent, TranslatePipe, APP_ICONS } from '@granary/shared';


@Component({
  selector: 'app-recipe-search-bar',
  standalone: true,
  imports: [CommonModule, SearchBarComponent, APP_ICONS, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <granary-search-bar
      [value]="searchQuery()"
      [placeholder]="'recipes.searchPlaceholder' | t"
      [clearLabel]="'search.clearTitle' | t"
      (valueChange)="queryChange.emit($event)">
      <button
        search-trailing
        type="button"
        class="flex w-9 h-9 justify-center items-center rounded-full bg-app-brand/15 hover:bg-app-brand/25 border-none cursor-pointer shrink-0 ml-1 active:scale-[0.92] transition-all"
        (click)="openFilters.emit()"
        [title]="'recipeFilters.buttonTooltip' | t"
        [attr.aria-label]="'recipeFilters.buttonTooltip' | t">
        <svg lucideSlidersHorizontal [size]="18" class="text-app-brand"></svg>
      </button>
    </granary-search-bar>
  `
})
export class RecipeSearchBarComponent {
  searchQuery = input<string>('');
  queryChange = output<string>();
  openFilters = output<void>();
}