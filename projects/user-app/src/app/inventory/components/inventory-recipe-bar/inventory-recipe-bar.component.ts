import { Component, input, output, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe, APP_ICONS } from '@granary/shared';


@Component({
  selector: 'app-inventory-recipe-bar',
  standalone: true,
  imports: [CommonModule, APP_ICONS, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <aside class="pointer-events-auto w-full min-w-0 h-14 bg-neutral-900 dark:bg-[#32362A] text-white border border-transparent dark:border-white/10 rounded-full py-2 pl-3.5 pr-2 flex items-center justify-between gap-2 shadow-[0_12px_30px_rgba(0,0,0,0.35)] animate-in fade-in transition-colors">
      <div class="flex items-center gap-2.5 min-w-0 flex-1 overflow-hidden">
        <div class="w-7 h-7 rounded-full bg-app-brand text-white flex items-center justify-center text-xs font-bold shrink-0">
          {{ count() }}
        </div>
        <div class="flex flex-col min-w-0 overflow-hidden">
          <span class="text-xs font-bold leading-4 truncate">
            {{ 'inventoryBar.selectedProducts' | t }}
          </span>
          <span class="text-[10px] text-neutral-400 truncate">{{ names() }}</span>
        </div>
      </div>

      <button 
        type="button"
        (click)="generate.emit()" 
        class="w-10 h-10 rounded-full bg-app-brand hover:brightness-110 border-none flex items-center justify-center cursor-pointer shrink-0 active:scale-95 transition-all" 
        [title]="'inventoryBar.generateRecipe' | t"
        [attr.aria-label]="'inventoryBar.generateRecipe' | t">
        <svg lucideSparkles [size]="16" class="text-white"></svg>
      </button>
    </aside>
  `
})
export class InventoryRecipeBarComponent {
  count = input.required<number>();
  names = input.required<string>();
  generate = output<void>();
}