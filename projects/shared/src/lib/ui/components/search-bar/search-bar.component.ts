import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { APP_ICONS } from '../../icons';

@Component({
  selector: 'granary-search-bar',
  standalone: true,
  imports: [APP_ICONS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'block w-full'
  },
  template: `
    <div
      class="flex h-12 w-full min-w-0 items-center gap-2.5 rounded-full border border-app-border bg-app-surface px-4 shadow-2xs box-border transition-colors focus-within:border-app-brand"
    >
      <svg lucideSearch [size]="18" class="shrink-0 text-app-muted" aria-hidden="true"></svg>

      <input
        type="text"
        class="min-w-0 flex-1 border-none bg-transparent text-sm font-semibold text-app-text outline-none placeholder:font-normal placeholder:text-app-muted font-['Plus_Jakarta_Sans',sans-serif]"
        [value]="value()"
        [placeholder]="placeholder()"
        (input)="valueChange.emit($any($event.target).value)"
        (keydown.enter)="submit($event)"
      />

      @if (value()) {
        <button
          type="button"
          class="flex shrink-0 cursor-pointer items-center justify-center border-none bg-transparent p-1 text-app-muted transition-colors hover:text-app-text"
          [title]="clearLabel()"
          [attr.aria-label]="clearLabel()"
          (click)="valueChange.emit('')"
        >
          <svg lucideX [size]="16" aria-hidden="true"></svg>
        </button>
      }

      <ng-content select="[search-trailing]"></ng-content>
    </div>
  `
})
export class SearchBarComponent {
  readonly value = input<string>('');
  readonly placeholder = input<string>('');
  readonly clearLabel = input<string>('Clear search');
  readonly valueChange = output<string>();
  readonly submitted = output<string>();

  protected submit(event: Event): void {
    event.preventDefault();
    this.submitted.emit((event.target as HTMLInputElement).value);
  }
}
