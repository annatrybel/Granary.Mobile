import { Component, ChangeDetectionStrategy, inject, signal, computed, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { AuthService, APP_ICONS, API_BASE_URL, TranslatePipe } from '@granary/shared';

@Component({
  selector: 'app-join-household',
  standalone: true,
  imports: [CommonModule, APP_ICONS, TranslatePipe], 
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="min-h-screen w-full flex items-center justify-center bg-app-bg text-app-text p-4">
      <div class="w-full max-w-md bg-app-surface border border-app-border rounded-[32px] p-6 shadow-xl flex flex-col items-center text-center gap-5">
        
        <!-- Ikona -->
        <div class="w-16 h-16 rounded-3xl bg-app-brand/15 text-app-brand flex items-center justify-center shadow-xs">
          <svg lucideUsers [size]="32" class="text-app-brand"></svg>
        </div>

        <!-- Nagłówek -->
        <div class="flex flex-col gap-1.5">
          <h1 class="text-2xl font-black tracking-tight text-app-text m-0">
            {{ 'householdJoin.title' | t:'Wspólna spiżarnia' }}
          </h1>
          
          @if (isSelfInvite()) {
            <p class="text-xs text-amber-600 dark:text-amber-400 font-medium m-0 max-w-xs leading-relaxed">
              To jest Twój własny link zaproszenia do Twojej spiżarni. Prześlij go współdomownikom!
            </p>
          } @else {
            <p class="text-xs text-app-muted font-medium m-0 max-w-xs leading-relaxed">
              {{ 'householdJoin.subtitle' | t:'Otrzymałeś zaproszenie do wspólnego zarządzania domowymi zapasami i listą zakupów.' }}
            </p>
          }
        </div>

        @if (errorMessage()) {
          <div class="w-full p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center gap-2.5">
            <svg lucideCircleAlert [size]="16" class="shrink-0"></svg>
            <span class="flex-1 text-left">{{ errorMessage() }}</span>
          </div>
        }

        <!-- SCENARIUSZ A: Użytkownik wszedł w swój własny link -->
        @if (isSelfInvite()) {
          <div class="w-full flex flex-col gap-3 pt-2">
            <button
              type="button"
              (click)="cancelAndGoHome()"
              class="w-full h-12 bg-app-brand hover:brightness-110 active:scale-[0.98] text-white font-bold text-sm rounded-full shadow-md flex items-center justify-center gap-2 border-none cursor-pointer transition-all">
              <span>Przejdź do Twojej spiżarni</span>
            </button>
          </div>
        }

        <!-- SCENARIUSZ B: Użytkownik JEST zalogowany i zaprosił go ktoś inny -->
        @else if (authService.isAuthenticated()) {
          <div class="w-full flex flex-col gap-3">
            <button
              type="button"
              (click)="joinHousehold()"
              [disabled]="isLoading()"
              class="w-full h-12 bg-app-brand hover:brightness-110 active:scale-[0.98] text-white font-bold text-sm rounded-full shadow-md flex items-center justify-center gap-2 border-none cursor-pointer transition-all disabled:opacity-50">
              @if (!isLoading()) {
                <svg lucideCheck [size]="16"></svg>
                <span>{{ 'householdJoin.joinBtn' | t:'Dołącz do tej spiżarni' }}</span>
              } @else {
                <span class="inline-block animate-spin border-2 border-white border-t-transparent rounded-full w-4 h-4"></span>
                <span>{{ 'householdJoin.joining' | t:'Dołączanie...' }}</span>
              }
            </button>

            <button
              type="button"
              (click)="cancelAndGoHome()"
              class="text-xs font-bold text-app-muted hover:text-app-text transition-colors bg-transparent border-none cursor-pointer p-1">
              {{ 'householdJoin.backToDashboard' | t:'Wróć do mojego pulpitu' }}
            </button>
          </div>
        } 
        
        <!-- SCENARIUSZ C: Użytkownik NIE JEST zalogowany -->
        @else {
          <div class="w-full flex flex-col gap-2.5 pt-2">
            <button
              type="button"
              (click)="goToAuth('login')"
              class="w-full h-12 bg-app-brand hover:brightness-110 active:scale-[0.98] text-white font-bold text-sm rounded-full shadow-md flex items-center justify-center gap-2 border-none cursor-pointer transition-all">
              <svg lucideLogIn [size]="16"></svg>
              <span>{{ 'householdJoin.loginToJoin' | t:'Zaloguj się, aby dołączyć' }}</span>
            </button>

            <button
              type="button"
              (click)="goToAuth('register')"
              class="w-full h-12 bg-app-surface-variant hover:bg-app-border border border-app-border text-app-text font-bold text-xs rounded-full flex items-center justify-center gap-2 cursor-pointer transition-all">
              <span>{{ 'householdJoin.registerToJoin' | t:'Nie masz konta? Utwórz konto' }}</span>
            </button>
          </div>
        }

      </div>
    </main>
  `
})
export class JoinHouseholdComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);
  private readonly cdr = inject(ChangeDetectorRef);
  protected readonly authService = inject(AuthService);

  readonly inviterId = signal<string>('');
  readonly isLoading = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);

  readonly isSelfInvite = computed(() => {
    const currentUserId = this.authService.currentUser()?.id;
    return !!currentUserId && !!this.inviterId() && currentUserId === this.inviterId();
  });

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id') ?? '';
    this.inviterId.set(id);

    if (this.isSelfInvite()) {
      localStorage.removeItem('granary_pending_join');
    } else if (id && !this.authService.isAuthenticated()) {
      localStorage.setItem('granary_pending_join', id);
    }
  }

  goToAuth(mode: 'login' | 'register'): void {
    this.router.navigate(['/auth'], { queryParams: { mode } });
  }

  cancelAndGoHome(): void {
    localStorage.removeItem('granary_pending_join');
    this.router.navigate(['/pulpit']);
  }

  joinHousehold(): void {
    const id = this.inviterId();
    if (!id) return;

    this.isLoading.set(true);
    this.errorMessage.set(null);

    this.http.post(`${this.apiBaseUrl}/profile/household/join/${id}`, {}).subscribe({
      next: () => {
        this.isLoading.set(false);
        localStorage.removeItem('granary_pending_join');
        this.router.navigate(['/pulpit']);
      },
      error: (err) => {
        this.isLoading.set(false);
        this.errorMessage.set(err?.error?.detail || err?.error?.message || 'Nie udało się dołączyć do spiżarni.');
        this.cdr.markForCheck();
      }
    });
  }
}