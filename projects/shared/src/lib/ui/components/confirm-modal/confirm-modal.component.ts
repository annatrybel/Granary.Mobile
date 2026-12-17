import { Component, ChangeDetectionStrategy, computed, inject, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslationService } from '../../../core/services/translation.service';
import { APP_ICONS } from '../../icons';

export type ConfirmModalIcon = 'alert' | 'logout' | 'lock' | 'unlock' | 'trash';

@Component({
  selector: 'app-confirm-modal',
  standalone: true,
  imports: [CommonModule, APP_ICONS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      
      <div class="fixed inset-0" (click)="cancel.emit()"></div>

      <div class="relative bg-app-surface border border-app-border rounded-[28px] p-6 shadow-2xl max-w-sm md:max-w-lg max-h-[90dvh] overflow-y-auto w-full flex flex-col items-center text-center gap-4 z-10 animate-in zoom-in-95 duration-200">
        
        <div [class]="iconBgClass()" class="w-14 h-14 rounded-2xl flex items-center justify-center shadow-xs">
          @switch (icon()) {
            @case ('logout') {
              <svg lucideLogOut [size]="26" [class]="iconColorClass()"></svg>
            }
            @case ('lock') {
              <svg lucideLock [size]="26" [class]="iconColorClass()"></svg>
            }
            @case ('unlock') {
              <svg lucideLockOpen [size]="26" [class]="iconColorClass()"></svg>
            }
            @case ('trash') {
              <svg lucideTrash [size]="26" [class]="iconColorClass()"></svg>
            }
            @default {
              @if (isDestructive()) {
                <svg lucideTriangleAlert [size]="26" [class]="iconColorClass()"></svg>
              } @else {
                <svg lucideCircleAlert [size]="26" [class]="iconColorClass()"></svg>
              }
            }
          }
        </div>

        <div class="flex flex-col gap-1.5">
          <h2 class="text-lg font-extrabold text-app-text tracking-tight m-0">
            {{ resolvedTitle() }}
          </h2>
          <p class="text-xs text-app-muted leading-relaxed m-0 font-medium">
            {{ message() }}
          </p>
        </div>

        <div class="flex items-center gap-2.5 w-full pt-1">
          <button
            type="button"
            (click)="cancel.emit()"
            class="flex-1 h-12 rounded-full border border-app-border hover:bg-app-surface-variant active:scale-[0.98] text-app-text font-bold text-xs transition-all cursor-pointer bg-transparent">
            {{ resolvedCancelText() }}
          </button>

          <button
            type="button"
            (click)="confirm.emit()"
            [class]="confirmButtonClass()"
            class="flex-1 h-12 rounded-full font-bold text-xs shadow-md active:scale-[0.98] transition-all cursor-pointer border-none flex items-center justify-center gap-1.5 text-white">
            <span>{{ resolvedConfirmText() }}</span>
          </button>
        </div>

      </div>
    </div>
  `
})
export class ConfirmModalComponent {
  private readonly translationService = inject(TranslationService);

  readonly title = input<string>();
  readonly message = input<string>('');
  readonly confirmText = input<string>();
  readonly cancelText = input<string>();
  readonly isDestructive = input<boolean>(true);
  readonly icon = input<ConfirmModalIcon>('alert');

  readonly confirm = output<void>();
  readonly cancel = output<void>();

  readonly resolvedTitle = computed(
    () => this.title() ?? this.translationService.translate('confirmModal.defaultTitle')
  );
  readonly resolvedConfirmText = computed(
    () => this.confirmText() ?? this.translationService.translate('confirmModal.defaultConfirm')
  );
  readonly resolvedCancelText = computed(
    () => this.cancelText() ?? this.translationService.translate('confirmModal.cancel')
  );

  iconBgClass(): string {
    return this.isDestructive() ? 'bg-rose-500/15' : 'bg-app-brand/15';
  }

  iconColorClass(): string {
    return this.isDestructive() ? 'text-rose-600 dark:text-rose-400' : 'text-app-brand';
  }

  confirmButtonClass(): string {
    return this.isDestructive()
      ? 'bg-rose-600 hover:bg-rose-700 shadow-rose-600/20'
      : 'bg-app-brand hover:brightness-110 shadow-app-brand/20';
  }
}
