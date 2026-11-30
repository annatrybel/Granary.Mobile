import { Component, ChangeDetectionStrategy, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { AuthService, APP_ICONS, TranslatePipe } from '@granary/shared';

@Component({
  selector: 'app-join-household',
  standalone: true,
  imports: [CommonModule, APP_ICONS, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="min-h-screen w-full flex items-center justify-center bg-app-bg text-app-text p-4">
      <div class="w-full max-w-md bg-app-surface border border-app-border rounded-[32px] p-6 shadow-xl flex flex-col items-center text-center gap-5">
        <div class="w-16 h-16 rounded-3xl bg-app-brand/15 text-app-brand flex items-center justify-center shadow-xs">
          <svg lucideUsers [size]="32" class="text-app-brand"></svg>
        </div>

        <div class="flex flex-col gap-1.5">
          <h1 class="text-2xl font-black tracking-tight text-app-text m-0">
            {{ 'householdJoin.title' | t:'Wspólna spiżarnia' }}
          </h1>

          <p class="text-xs text-app-muted font-medium m-0 max-w-xs leading-relaxed">
            {{ 'householdJoin.unavailable' | t:'Funkcja współdzielonej spiżarni jest obecnie w przygotowaniu i będzie dostępna wkrótce.' }}
          </p>
        </div>

        <div class="w-full flex flex-col gap-3 pt-2">
          @if (authService.isAuthenticated()) {
            <button
              type="button"
              (click)="goHome()"
              class="w-full h-12 bg-app-brand hover:brightness-110 active:scale-[0.98] text-white font-bold text-sm rounded-full shadow-md flex items-center justify-center gap-2 border-none cursor-pointer transition-all">
              <span>{{ 'householdJoin.backToDashboard' | t:'Wróć do mojego pulpitu' }}</span>
            </button>
          } @else {
            <button
              type="button"
              (click)="goToAuth()"
              class="w-full h-12 bg-app-brand hover:brightness-110 active:scale-[0.98] text-white font-bold text-sm rounded-full shadow-md flex items-center justify-center gap-2 border-none cursor-pointer transition-all">
              <svg lucideLogIn [size]="16"></svg>
              <span>{{ 'auth.login' | t:'Zaloguj się' }}</span>
            </button>
          }
        </div>
      </div>
    </main>
  `
})
export class JoinHouseholdComponent implements OnInit {
  private readonly router = inject(Router);
  protected readonly authService = inject(AuthService);

  ngOnInit(): void {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem('granary_pending_join');
    }
  }

  goHome(): void {
    this.router.navigate(['/pulpit']);
  }

  goToAuth(): void {
    this.router.navigate(['/auth'], { queryParams: { mode: 'login' } });
  }
}