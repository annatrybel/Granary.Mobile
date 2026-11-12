import { Component, input, output, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ShoppingListItem, APP_ICONS } from '@granary/shared';
import { TranslatePipe } from '@granary/shared'; 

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
            aria-label="Zmniejsz">
            <svg lucideMinus [size]="10" ></svg>
          </button>
          
          <div class="flex items-center justify-center gap-1 px-1">
            <input
              type="number"
              inputmode="decimal"
              [value]="item().quantity"
              [min]="minimumQuantity()"
              [step]="quantityStep()"
              (change)="onQuantityChange($event)"
              class="w-12 text-center text-xs font-bold text-app-text bg-transparent border-none outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" />
          </div>

          <button 
            type="button" 
            class="w-6 h-6 flex items-center justify-center rounded-full bg-app-surface border border-app-border text-app-text shadow-2xs active:scale-90 transition-transform cursor-pointer"
            (click)="changeQuantity(1)"
            aria-label="Zwiększ">
            <svg lucidePlus [size]="10" ></svg>
          </button>
        </div>

        @if (allowedUnits().length > 1) {
          <div class="flex h-7 items-center rounded-full border border-app-border bg-app-surface-variant px-2">
            <select
              [value]="item().unit"
              (change)="onUnitChange($event)"
              class="max-w-12 text-xs font-bold text-app-text bg-transparent border-none outline-none cursor-pointer">
              @for (unit of allowedUnits(); track unit) {
                <option [value]="unit">{{ unit }}</option>
              }
            </select>
          </div>
        } @else {
          <span class="min-w-8 text-center text-xs font-bold text-app-text select-none">{{ item().unit }}</span>
        }

        <button 
          type="button" 
          class="p-1 flex items-center justify-center text-app-muted hover:text-rose-500 transition-colors cursor-pointer border-none bg-transparent active:scale-90"
          (click)="delete.emit()" 
          [title]="'itemCard.deleteTitle' | t:'Usuń pozycję'">
          <svg lucideTrash [size]="15" ></svg>
        </button>
      </div>

    </article>
  `
})
export class ShoppingItemCardComponent {
  item = input.required<ShoppingListItem>();
  toggle = output<string>();
  quantityChange = output<{ quantity: number; unit: string }>();
  delete = output<void>();

  allowedUnits(): string[] {
    if (!this.item().productId) {
      return ['szt.', 'g', 'kg', 'ml', 'l', 'op.'];
    }

    const unit = this.normalizedUnit(this.item().unit);
    if (unit === 'g' || unit === 'kg') return ['g', 'kg'];
    if (unit === 'ml' || unit === 'l') return ['ml', 'l'];
    return [this.item().unit];
  }

  quantityStep(): number {
    const unit = this.normalizedUnit(this.item().unit);
    if (unit === 'g' || unit === 'ml') return 50;
    if (unit === 'kg' || unit === 'l') return 0.5;
    return 1;
  }

  private normalizedUnit(unit: string): string {
    return unit.toLowerCase().replace('.', '').trim();
  }

  minimumQuantity(): number {
    return this.quantityStep() >= 1 ? 1 : 0.1;
  }

  changeQuantity(direction: number): void {
    const step = this.quantityStep();
    const currentQuantity = Number(this.item().quantity) || 1;
    let nextQuantity = currentQuantity + direction * step;

    if (currentQuantity === 1 && direction > 0 && step >= 50) {
      nextQuantity = step;
    }

    this.emitQuantity(Math.max(
      this.minimumQuantity(),
      Math.round(nextQuantity * 100) / 100
    ));
  }

  onQuantityChange(event: Event): void {
    const input = event.target as HTMLInputElement;
    const value = Number.parseFloat(input.value.replace(',', '.'));
    const quantity = Number.isFinite(value) && value > 0
      ? Math.max(this.minimumQuantity(), Math.round(value * 100) / 100)
      : this.minimumQuantity();

    input.value = String(quantity);
    this.emitQuantity(quantity);
  }

  onUnitChange(event: Event): void {
    const select = event.target as HTMLSelectElement;
    const previousUnit = this.normalizedUnit(this.item().unit);
    const nextUnit = select.value;
    const currentQuantity = Number(this.item().quantity) || 1;
    let quantity = currentQuantity;

    if ((previousUnit === 'g' && nextUnit === 'kg') ||
        (previousUnit === 'ml' && nextUnit === 'l')) {
      quantity = Math.max(0.1, Math.round((currentQuantity / 1000) * 100) / 100);
    } else if ((previousUnit === 'kg' && nextUnit === 'g') ||
               (previousUnit === 'l' && nextUnit === 'ml')) {
      quantity = Math.round(currentQuantity * 1000);
    }

    this.quantityChange.emit({ quantity, unit: nextUnit });
  }

  private emitQuantity(quantity: number): void {
    this.quantityChange.emit({ quantity, unit: this.item().unit });
  }
}