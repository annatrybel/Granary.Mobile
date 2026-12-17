import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Location } from '@angular/common';
import { RouterLink } from '@angular/router';
import { APP_ICONS, TranslatePipe } from '@granary/shared';

@Component({
  selector: 'app-privacy-policy',
  standalone: true,
  imports: [RouterLink, APP_ICONS, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="min-h-screen w-full bg-app-bg text-app-text px-4 md:px-6 py-8 md:py-12 overflow-x-hidden">
      <div class="max-w-5xl mx-auto flex flex-col gap-5">
        <div class="flex items-center gap-3">
          <button
            type="button"
            (click)="goBack()"
            class="w-10 h-10 rounded-full bg-app-surface border border-app-border flex items-center justify-center text-app-text cursor-pointer"
            [attr.aria-label]="'common.back' | t">
            <svg lucideArrowLeft [size]="18"></svg>
          </button>
          <h1 class="m-0 text-xl font-black tracking-tight text-app-text">
            {{ 'profile.privacy' | t }}
          </h1>
        </div>

        <section class="w-full max-w-4xl mx-auto bg-app-surface border border-app-border rounded-3xl p-6 md:p-8 shadow-sm flex flex-col gap-4 text-sm leading-relaxed text-app-muted">
          <p class="m-0 text-app-text font-semibold">
            {{ 'privacy.intro' | t }}
          </p>

          <div>
            <h2 class="text-sm font-bold text-app-text m-0 mb-1">
              {{ 'privacy.sectionAccountTitle' | t }}
            </h2>
            <p class="m-0">
              {{ 'privacy.sectionAccountBody' | t }}
            </p>
          </div>

          <div>
            <h2 class="text-sm font-bold text-app-text m-0 mb-1">
              {{ 'privacy.sectionOfflineTitle' | t }}
            </h2>
            <p class="m-0">
              {{ 'privacy.sectionOfflineBody' | t }}
            </p>
          </div>

          <div>
            <h2 class="text-sm font-bold text-app-text m-0 mb-1">
              {{ 'privacy.sectionNotificationsTitle' | t }}
            </h2>
            <p class="m-0">
              {{ 'privacy.sectionNotificationsBody' | t }}
            </p>
          </div>

          <div class="pt-2">
            <a routerLink="/pulpit" class="text-xs font-bold text-app-brand hover:underline">
              {{ 'householdJoin.backToApp' | t }}
            </a>
          </div>
        </section>
      </div>
    </main>
  `,
})
export class PrivacyPolicyComponent {
  private readonly location = inject(Location);

  goBack(): void {
    this.location.back();
  }
}
