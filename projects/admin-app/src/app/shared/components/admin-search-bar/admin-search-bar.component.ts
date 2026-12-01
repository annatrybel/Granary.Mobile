import { Component, computed, inject, input, output, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { APP_ICONS, TranslatePipe, TranslationService } from '@granary/shared';

@Component({
  selector: 'app-admin-search-bar',
  standalone: true,
  imports: [CommonModule, FormsModule, APP_ICONS, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex items-center h-11 w-full bg-neutral-100/70 hover:bg-neutral-200/60 dark:bg-neutral-800 dark:hover:bg-neutral-700/60 focus-within:bg-white dark:focus-within:bg-neutral-800 border border-neutral-200/80 dark:border-neutral-700 focus-within:border-[#536500] dark:focus-within:border-[#9DC400] rounded-xl px-3.5 transition-all shadow-2xs">
      
      <svg lucideSearch [size]="16" class="text-neutral-400 dark:text-neutral-500 shrink-0 mr-2.5 pointer-events-none"></svg>

      <input
        type="text"
        [value]="value()"
        (input)="onInput($event)"
        (keyup.enter)="searchSubmit.emit(value())"
        [placeholder]="resolvedPlaceholder()"
        class="flex-1 min-w-0 bg-transparent border-none outline-none text-xs font-medium text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 placeholder:font-normal"
      />

      @if (value()) {
        <button
          type="button"
          (click)="clear()"
          [title]="'admin.common.clear' | t"
          [attr.aria-label]="'admin.common.clear' | t"
          class="text-neutral-400 hover:text-neutral-700 dark:text-neutral-500 dark:hover:text-neutral-300 text-xs font-bold p-1 ml-1 cursor-pointer transition-colors">
          ✕
        </button>
      }

    </div>
  `
})
export class AdminSearchBarComponent {
  private readonly translationService = inject(TranslationService);

  value = input<string>('');
  placeholder = input<string>();

  valueChange = output<string>();
  searchSubmit = output<string>();

  readonly resolvedPlaceholder = computed(
    () => this.placeholder() ?? this.translationService.translate('admin.common.searchPlaceholder')
  );

  onInput(event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    this.valueChange.emit(val);
  }

  clear(): void {
    this.valueChange.emit('');
    this.searchSubmit.emit('');
  }
}
