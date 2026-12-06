import { Injectable, effect, inject, untracked } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, finalize, shareReplay, tap } from 'rxjs';
import { API_BASE_URL, AuthService, ProfileService, UserProfileDto, TranslationService, ThemeService } from '@granary/shared';

@Injectable({ providedIn: 'root' })
export class ProfilePreferencesService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);
  private readonly authService = inject(AuthService);
  private readonly profileService = inject(ProfileService);
  private readonly themeService = inject(ThemeService);
  private readonly translationService = inject(TranslationService);

  private profileRequest?: Observable<UserProfileDto>;
  private profileRequestUserId: string | null = null;
  private lastLoadedSessionKey: string | null = null;

  constructor() {
    effect(() => {
      const userId = this.authService.currentUserId();
      const sessionId = this.authService.sessionId();

      untracked(() => {
        if (!userId) {
          this.lastLoadedSessionKey = null;
          return;
        }

        const sessionKey = `${sessionId}:${userId}`;
        if (this.lastLoadedSessionKey === sessionKey) {
          return;
        }

        this.lastLoadedSessionKey = sessionKey;
        this.getProfile().subscribe({
          error: error => console.warn('Nie udało się pobrać preferencji profilu:', error)
        });
      });
    });
  }

  getProfile(): Observable<UserProfileDto> {
    const requestUserId = this.authService.currentUserId();
    if (!this.profileRequest || this.profileRequestUserId !== requestUserId) {
      this.profileRequestUserId = requestUserId;
      this.profileRequest = this.profileService.getProfile().pipe(
        tap(profile => {
          if (this.authService.currentUserId() === requestUserId) this.applyProfile(profile);
        }),
        finalize(() => {
          if (this.profileRequestUserId === requestUserId) {
            this.profileRequest = undefined;
            this.profileRequestUserId = null;
          }
        }),
        shareReplay(1)
      );
    }

    return this.profileRequest;
  }

  setPassword(newPassword: string): Observable<boolean> {
    return this.http.post<boolean>(`${this.apiBaseUrl}/profile/set-password`, { newPassword });
  }

  private applyProfile(profile: UserProfileDto): void {
    if (typeof profile.darkMode === 'boolean') {
      this.themeService.setTheme(profile.darkMode ? 'dark' : 'light', false);
    }

    if (typeof profile.language === 'string' && profile.language.trim()) {
      this.translationService.setLanguage(profile.language, false);
    }

    this.authService.saveCurrentUser({
      ...this.authService.currentUser(),
      ...profile
    });
  }
}
