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
    <main class="min-h-screen w-full bg-app-bg text-app-text px-4 py-8">
      <div class="max-w-xl mx-auto flex flex-col gap-5">
        <div class="flex items-center gap-3">
          <button
            type="button"
            (click)="goBack()"
            class="w-10 h-10 rounded-full bg-app-surface border border-app-border flex items-center justify-center text-app-text cursor-pointer"
            [attr.aria-label]="'common.back' | t:'Wróć'">
            <svg lucideArrowLeft [size]="18"></svg>
          </button>
          <h1 class="m-0 text-xl font-black tracking-tight text-app-text">
            {{ 'profile.privacy' | t:'Polityka prywatności' }}
          </h1>
        </div>

        <section class="bg-app-surface border border-app-border rounded-3xl p-6 shadow-sm flex flex-col gap-4 text-sm leading-relaxed text-app-muted">
          <p class="m-0 text-app-text font-semibold">
            {{ 'privacy.intro' | t:'Granary przetwarza wyłącznie dane niezbędne do prowadzenia Twojego konta, spiżarni, list zakupów oraz powiadomień o terminach ważności.' }}
          </p>

          <div>
            <h2 class="text-sm font-bold text-app-text m-0 mb-1">
              {{ 'privacy.sectionAccountTitle' | t:'1. Dane konta' }}
            </h2>
            <p class="m-0">
              {{ 'privacy.sectionAccountBody' | t:'Przechowujemy adres e-mail, nazwę użytkownika, wybrane preferencje językowe, motyw, dietę oraz opcjonalne zdjęcie profilowe.' }}
            </p>
          </div>

          <div>
            <h2 class="text-sm font-bold text-app-text m-0 mb-1">
              {{ 'privacy.sectionOfflineTitle' | t:'2. Tryb offline i pamięć lokalna' }}
            </h2>
            <p class="m-0">
              {{ 'privacy.sectionOfflineBody' | t:'Aplikacja zapisuje kopię Twoich zapasów, list zakupów i przepisów w pamięci przeglądarki (IndexedDB / localStorage), aby działać bez dostępu do sieci. Dane te są usuwane z urządzenia po wylogowaniu.' }}
            </p>
          </div>

          <div>
            <h2 class="text-sm font-bold text-app-text m-0 mb-1">
              {{ 'privacy.sectionNotificationsTitle' | t:'3. Powiadomienia i funkcje AI' }}
            </h2>
            <p class="m-0">
              {{ 'privacy.sectionNotificationsBody' | t:'Subskrypcje powiadomień push oraz rozpoznawanie zdjęć produktów są opcjonalne i uruchamiane wyłącznie na wyraźne żądanie użytkownika.' }}
            </p>
          </div>

          <div class="pt-2">
            <a routerLink="/pulpit" class="text-xs font-bold text-app-brand hover:underline">
              {{ 'householdJoin.backToDashboard' | t:'Wróć do aplikacji' }}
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
