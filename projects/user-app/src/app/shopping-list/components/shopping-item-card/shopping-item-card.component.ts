import { Component, input, output, inject, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  ShoppingListItem,
  APP_ICONS,
  TranslatePipe,
  TranslationService,
  MAX_ITEM_QUANTITY,
  CANONICAL_UNITS,
  normalizeUnit,
  toCanonicalUnit,
  getQuantityStep,
  getMinQuantity,
  clampQuantity,
  convertQuantityForUnitChange
} from '@granary/shared';

@Component({
  selector: 'app-shopping-item-card',
  standalone: true,
  imports: [CommonModule, APP_ICONS, TranslatePipe], 
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article 
      class="flex p-3.5 justify-between items-center w-full rounded-[22px] border border-app-border bg-app-surface shadow-2xs backdrop-blur-md cursor-pointer transition-all active:scale-[0.99]"
      [class.opacity-65]="item().isChecked"
      [class.bg-app-surface-variant/80]="item().isChecked"
      (click)="toggle.emit(item().id)">
      
      <!-- Lewa strona: Checkbox i nazwa -->
      <div class="flex items-center gap-3 min-w-0">
        <div 
          class="w-7 h-7 flex items-center justify-center rounded-full border-2 transition-all shrink-0"
          [class.bg-app-brand]="item().isChecked"
          [class.border-app-brand]="item().isChecked"
          [class.text-white]="item().isChecked"
          [class.border-app-border]="!item().isChecked"
          [class.bg-transparent]="!item().isChecked">
          @if (item().isChecked) {
            <svg lucideCheck [size]="14" ></svg>
          }
        </div>

        <div class="flex flex-col gap-0.5 min-w-0">
          <span 
            class="text-sm font-bold leading-5 text-app-text truncate transition-colors"
            [class.line-through]="item().isChecked"
            [class.text-app-muted]="item().isChecked"
            [class.font-normal]="item().isChecked">
            {{ item().name }}
          </span>
          <span class="inline-flex px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[10px] font-bold leading-4 self-start">
            {{ item().categoryName }}
          </span>
        </div>
      </div>

      <div class="flex items-center gap-2.5 shrink-0" (click)="$event.stopPropagation()">
        <div class="flex p-0.5 items-center rounded-full border border-app-border bg-app-surface-variant">
          <button 
            type="button" 
            class="w-6 h-6 flex items-center justify-center rounded-full bg-app-surface border border-app-border text-app-text shadow-2xs active:scale-90 transition-transform cursor-pointer"
            (click)="changeQuantity(-1)"
            [attr.aria-label]="'itemCard.decreaseAria' | t">
            <svg lucideMinus [size]="10" ></svg>
          </button>
          
          <div class="flex items-center justify-center gap-1 px-1">
            <input
              type="number"
              inputmode="decimal"
              [value]="item().quantity"
              [min]="minimumQuantity()"
              [max]="maxQuantity"
              [step]="quantityStep()"
              (change)="onQuantityChange($event)"
              class="w-12 text-center text-xs font-bold text-app-text bg-transparent border-none outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" />
          </div>

          <button 
            type="button" 
            class="w-6 h-6 flex items-center justify-center rounded-full bg-app-surface border border-app-border text-app-text shadow-2xs active:scale-90 transition-transform cursor-pointer"
            (click)="changeQuantity(1)"
            [attr.aria-label]="'itemCard.increaseAria' | t">
            <svg lucidePlus [size]="10" ></svg>
          </button>
        </div>

        @if (allowedUnits().length > 1) {
          <div class="flex h-7 items-center rounded-full border border-app-border bg-app-surface-variant px-2">
            <select
              [value]="canonicalUnit()"
              (change)="onUnitChange($event)"
              class="max-w-14 text-xs font-bold text-app-text bg-transparent border-none outline-none cursor-pointer">
              @for (unit of allowedUnits(); track unit) {
                <option [value]="unit">{{ formatUnit(unit) }}</option>
              }
            </select>
          </div>
        } @else {
          <span class="min-w-8 text-center text-xs font-bold text-app-text select-none">{{ formatUnit(item().unit) }}</span>
        }

        <button 
          type="button" 
          class="p-1 flex items-center justify-center text-app-muted hover:text-rose-500 transition-colors cursor-pointer border-none bg-transparent active:scale-90"
          (click)="delete.emit()" 
          [title]="'itemCard.deleteTitle' | t"
          [attr.aria-label]="'itemCard.deleteTitle' | t">
          <svg lucideTrash [size]="15" ></svg>
        </button>
      </div>

    </article>
  `
})
export class ShoppingItemCardComponent {
  private readonly translationService = inject(TranslationService);

  item = input.required<ShoppingListItem>();
  toggle = output<string>();
  quantityChange = output<{ quantity: number; unit: string }>();
  delete = output<void>();

  readonly maxQuantity = MAX_ITEM_QUANTITY;

  canonicalUnit(): string {
    return toCanonicalUnit(this.item().unit);
  }

  allowedUnits(): readonly string[] {
    if (!this.item().productId) {
      return CANONICAL_UNITS;
    }

    const unit = normalizeUnit(this.item().unit);
    if (unit === 'g' || unit === 'kg') return ['g', 'kg'];
    if (unit === 'ml' || unit === 'l') return ['ml', 'l'];
    return [toCanonicalUnit(this.item().unit)];
  }

  formatUnit(unit: string): string {
    const canonical = normalizeUnit(unit);
    return this.translationService.tryTranslate(`units.short.${canonical}`) ?? unit;
  }

  quantityStep(): number {
    return getQuantityStep(this.item().unit);
  }

  minimumQuantity(): number {
    return getMinQuantity(this.item().unit);
  }

  changeQuantity(direction: number): void {
    const step = this.quantityStep();
    const currentQuantity = Number(this.item().quantity) || 1;
    let nextQuantity = currentQuantity + direction * step;

    if (currentQuantity === 1 && direction > 0 && step >= 50) {
      nextQuantity = step;
    }

    this.emitQuantity(clampQuantity(nextQuantity, this.minimumQuantity(), MAX_ITEM_QUANTITY));
  }

  onQuantityChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    const value = Number.parseFloat(input.value.replace(',', '.'));
    const quantity = Number.isFinite(value) && value > 0
      ? clampQuantity(value, this.minimumQuantity(), MAX_ITEM_QUANTITY)
      : this.minimumQuantity();

    input.value = String(quantity);
    this.emitQuantity(quantity);
  }

  onUnitChange(event: Event): void {
    const select = event.target as HTMLSelectElement;
    const nextUnit = select.value;
    const currentQuantity = Number(this.item().quantity) || 1;
    const quantity = convertQuantityForUnitChange(currentQuantity, this.item().unit, nextUnit, false);

    this.quantityChange.emit({ quantity, unit: nextUnit });
  }

  private emitQuantity(quantity: number): void {
    this.quantityChange.emit({ quantity, unit: this.item().unit });
  }
}