import { Component, input, output, inject, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  ShoppingListItem,
  APP_ICONS,
  TranslatePipe,
  TranslationService,
  MAX_ITEM_QUANTITY,
  getAllowedUnits,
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
  imports: [CommonModule, FormsModule, APP_ICONS, TranslatePipe], 
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article 
      class="flex min-w-0 w-full items-center justify-between gap-2 py-1.5 px-2.5 sm:py-2 sm:px-3.5 rounded-[22px] border border-app-border bg-app-surface shadow-2xs backdrop-blur-md cursor-pointer transition-all active:scale-[0.99]"
      [class.opacity-65]="item().isChecked"
      [class.bg-app-surface-variant/80]="item().isChecked"
      (click)="toggle.emit(item().id)">
      
      <div class="flex items-center gap-2 min-w-0 flex-1">
        <div 
          class="w-6 h-6 flex items-center justify-center rounded-full border-2 transition-all shrink-0"
          [class.bg-app-brand]="item().isChecked"
          [class.border-app-brand]="item().isChecked"
          [class.text-white]="item().isChecked"
          [class.border-app-border]="!item().isChecked"
          [class.bg-transparent]="!item().isChecked">
          @if (item().isChecked) {
            <svg lucideCheck [size]="13" ></svg>
          }
        </div>

        <div class="min-w-0 flex-1">
          <span 
            class="block text-xs sm:text-sm font-semibold leading-tight break-words line-clamp-2 text-app-text transition-colors"
            [class.line-through]="item().isChecked"
            [class.text-app-muted]="item().isChecked"
            [class.font-normal]="item().isChecked">
            {{ item().name }}
          </span>
        </div>
      </div>

      <div class="flex shrink-0 items-center gap-1 sm:gap-1.5" (click)="$event.stopPropagation()">
        <div class="flex h-6 sm:h-7 items-center rounded-full border border-app-border bg-app-surface-variant p-0.5">
          <button
            type="button"
            class="flex h-5 w-5 items-center justify-center rounded-full border border-app-border bg-app-surface text-[11px] text-app-text shadow-2xs transition-transform active:scale-90 cursor-pointer"
            (click)="changeQuantity(-1)"
            [attr.aria-label]="'itemCard.decreaseAria' | t">
            <svg lucideMinus [size]="10" ></svg>
          </button>
          
          <div class="flex items-center justify-center">
            <input
              type="number"
              inputmode="decimal"
              [value]="item().quantity"
              [min]="minimumQuantity()"
              [max]="maxQuantity"
              [step]="quantityStep()"
              (change)="onQuantityChange($event)"
              class="w-9 sm:w-10 text-[11px] sm:text-xs text-center font-[inherit] font-medium leading-none text-app-text bg-transparent border-none outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" />
          </div>

          <button
            type="button"
            class="flex h-5 w-5 items-center justify-center rounded-full border border-app-border bg-app-surface text-[11px] text-app-text shadow-2xs transition-transform active:scale-90 cursor-pointer"
            (click)="changeQuantity(1)"
            [attr.aria-label]="'itemCard.increaseAria' | t">
            <svg lucidePlus [size]="10" ></svg>
          </button>
        </div>

        @if (allowedUnits().length > 1) {
          <div class="flex h-6 sm:h-7 items-center rounded-full border border-app-border bg-app-surface-variant">
            <select
              [ngModel]="canonicalUnit()"
              (ngModelChange)="onUnitChange($event)"
              class="h-6 sm:h-7 max-w-14 pl-2 pr-1 text-[11px] sm:text-xs font-[inherit] font-medium leading-none text-app-text bg-transparent border-none outline-none cursor-pointer">
              @for (unit of allowedUnits(); track unit) {
                <option [value]="unit">{{ formatUnit(unit) }}</option>
              }
            </select>
          </div>
        } @else {
          <span class="flex h-6 sm:h-7 min-w-8 items-center justify-center px-2 text-[11px] sm:text-xs font-[inherit] font-medium leading-none text-app-text select-none">{{ formatUnit(item().unit) }}</span>
        }

        <button 
          type="button" 
          class="p-1 flex items-center justify-center text-app-muted hover:text-rose-500 transition-colors cursor-pointer border-none bg-transparent active:scale-90 shrink-0"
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
    return getAllowedUnits(this.item().unit, !this.item().productId);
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

  onUnitChange(nextUnit: string): void {
    const currentQuantity = Number(this.item().quantity) || 1;
    const quantity = convertQuantityForUnitChange(currentQuantity, this.item().unit, nextUnit, false);

    this.quantityChange.emit({ quantity, unit: nextUnit });
  }

  private emitQuantity(quantity: number): void {
    this.quantityChange.emit({ quantity, unit: this.item().unit });
  }
}