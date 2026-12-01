import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type FlagSize = 'sm' | 'md';

@Component({
  selector: 'app-language-flag',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span
      class="inline-flex items-center justify-center overflow-hidden rounded-[3px] ring-1 ring-neutral-900/15 dark:ring-white/25 bg-neutral-100 dark:bg-neutral-800 shrink-0 align-middle"
      [class.w-4]="size() === 'sm'"
      [class.h-3]="size() === 'sm'"
      [class.w-5]="size() === 'md'"
      [class.h-3.5]="size() === 'md'"
      aria-hidden="true"
    >
      @switch (normalizedCode()) {
        @case ('pl') {
          <svg viewBox="0 0 16 12" class="w-full h-full block" focusable="false">
            <rect width="16" height="6" y="0" fill="#FFFFFF" />
            <rect width="16" height="6" y="6" fill="#DC143C" />
          </svg>
        }
        @case ('en') {
          <svg viewBox="0 0 60 36" class="w-full h-full block" focusable="false">
            <rect width="60" height="36" fill="#012169" />
            <path d="M0,0 L60,36 M60,0 L0,36" stroke="#FFFFFF" stroke-width="6" />
            <path d="M0,0 L60,36 M60,0 L0,36" stroke="#C8102E" stroke-width="2.5" />
            <path d="M30,0 V36 M0,18 H60" stroke="#FFFFFF" stroke-width="10" />
            <path d="M30,0 V36 M0,18 H60" stroke="#C8102E" stroke-width="6" />
          </svg>
        }
        @case ('de') {
          <svg viewBox="0 0 16 12" class="w-full h-full block" focusable="false">
            <rect width="16" height="4" y="0" fill="#111111" />
            <rect width="16" height="4" y="4" fill="#DD0000" />
            <rect width="16" height="4" y="8" fill="#FFCE00" />
          </svg>
        }
        @case ('uk') {
          <svg viewBox="0 0 16 12" class="w-full h-full block" focusable="false">
            <rect width="16" height="6" y="0" fill="#005BBB" />
            <rect width="16" height="6" y="6" fill="#FFD500" />
          </svg>
        }
        @default {
          <span
            class="text-[9px] font-extrabold uppercase leading-none text-neutral-700 dark:text-neutral-200"
          >
            {{ fallbackEmoji() || normalizedCode() }}
          </span>
        }
      }
    </span>
  `,
})
export class LanguageFlagComponent {
  readonly code = input.required<string>();
  readonly fallbackEmoji = input<string>('');
  readonly size = input<FlagSize>('sm');

  readonly normalizedCode = computed(() => this.code().trim().toLowerCase().split(/[-_]/)[0] ?? '');
}
