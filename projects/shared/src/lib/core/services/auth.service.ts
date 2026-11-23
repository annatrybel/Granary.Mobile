import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { tap, catchError, shareReplay, finalize } from 'rxjs/operators';
import { API_BASE_URL } from '../tokens/api-base-url.token';
import { APP_CONFIG } from '../tokens/app-config.token';
import { LOGOUT_CLEANUP } from '../tokens/logout-cleanup.token';
import {
  LoginDto,
  RegisterDto,
  ConfirmEmailDto,
  AuthResponseDto,
  ResetPasswordDto,
} from '../../models/auth.models';

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);
  private readonly config = inject(APP_CONFIG);

private readonly logoutCleanups = (inject<any>(LOGOUT_CLEANUP, { optional: true }) ?? []).flat();
  
  private readonly tokenKey = 'granary_token';
  private readonly refreshTokenKey = 'granary_refresh_token';
  private readonly userKey = 'granary_user';
  private readonly pendingLoginKey = 'granary_pending_external_login';
  private readonly pendingLoginTtlMs = 10 * 60 * 1000;

  readonly token = signal<string | null>(this.getStoredItem(this.tokenKey));
  readonly refreshTokenSignal = signal<string | null>(this.getStoredItem(this.refreshTokenKey));
  readonly isAuthenticated = computed<boolean>(() => !!this.token());
  readonly currentUser = signal<any | null>(this.getStoredUser());

  private refreshInProgress$: Observable<AuthResponseDto> | null = null;

  getToken(): string | null {
    return this.token();
  }

  getRefreshToken(): string | null {
    return this.refreshTokenSignal();
  }

  hasUnexpiredToken(): boolean {
    return this.getUnexpiredTokenClaims() !== null;
  }

  hasRole(requiredRole: string): boolean {
    if (!requiredRole.trim()) return false;

    const claims = this.getUnexpiredTokenClaims();
    if (!claims) return false;

    const roleClaims = [
      claims['role'],
      claims['roles'],
      claims['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'],
      claims['http://schemas.xmlsoap.org/ws/2005/05/identity/claims/role'],
    ];

    const roles = roleClaims.flatMap(value =>
      typeof value === 'string'
        ? [value]
        : Array.isArray(value)
          ? value.filter((role): role is string => typeof role === 'string')
          : []
    );

    return roles.some(role => role.toLowerCase() === requiredRole.trim().toLowerCase());
  }

  private getUnexpiredTokenClaims(): Record<string, unknown> | null {
    const token = this.getToken();
    if (!token) return null;

    const parts = token.split('.');
    if (parts.length !== 3 || parts.some(part => !part)) return null;

    const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const paddedPayload = payload.padEnd(Math.ceil(payload.length / 4) * 4, '=');

    try {
      const claims: unknown = JSON.parse(atob(paddedPayload));
      if (typeof claims !== 'object' || claims === null || Array.isArray(claims)) return null;

      const tokenClaims = claims as Record<string, unknown>;
      const expiration = tokenClaims['exp'];
      return typeof expiration === 'number' &&
        Number.isFinite(expiration) &&
        expiration * 1000 > Date.now()
        ? tokenClaims
        : null;
    } catch {
      return null;
    }
  }

  setTokens(accessToken: string, refreshToken: string): void {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(this.tokenKey, accessToken);
      localStorage.setItem(this.refreshTokenKey, refreshToken);
    }
    this.token.set(accessToken);
    this.refreshTokenSignal.set(refreshToken);
  }

  saveCurrentUser(user: any): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(this.userKey, JSON.stringify(user));
      }
      this.currentUser.set(user);
    } catch (e) {
      console.error('Błąd zapisu profilu w localStorage:', e);
    }
  }

  private getStoredUser(): any | null {
    try {
      if (typeof localStorage === 'undefined') return null;
      const data = localStorage.getItem(this.userKey);
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  }

  private getStoredItem(key: string): string | null {
    return typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
  }

  login(credentials: LoginDto): Observable<AuthResponseDto> {
    return this.http.post<AuthResponseDto>(`${this.apiBaseUrl}/authentication/login`, credentials).pipe(
      tap(response => {
        if (response?.token && response?.refreshToken) {
          this.setTokens(response.token, response.refreshToken);
        }
      })
    );
  }

  adminLogin(credentials: LoginDto): Observable<AuthResponseDto> {
    return this.http.post<AuthResponseDto>(`${this.apiBaseUrl}/authentication/admin-login`, credentials).pipe(
      tap(response => {
        if (response?.token && response?.refreshToken) {
          this.setTokens(response.token, response.refreshToken);
        }
      })
    );
  }

  refreshToken(): Observable<AuthResponseDto> {
    if (this.refreshInProgress$) {
      return this.refreshInProgress$;
    }

    const currentRefreshToken = this.getRefreshToken();
    if (!currentRefreshToken) {
      this.logout();
      return throwError(() => new Error('Brak tokena odświeżającego.'));
    }

    this.refreshInProgress$ = this.http.post<AuthResponseDto>(`${this.apiBaseUrl}/authentication/refresh-token`, {
      refreshToken: currentRefreshToken
    }).pipe(
      tap(response => {
        this.setTokens(response.token, response.refreshToken);
      }),
      catchError(err => {
        this.logout();
        return throwError(() => err);
      }),
      finalize(() => {
        this.refreshInProgress$ = null;
      }),
      shareReplay(1)
    );

    return this.refreshInProgress$;
  }

  register(dto: RegisterDto): Observable<void> {
    const payload = {
      ...dto,
      frontendOrigin: typeof window !== 'undefined' ? window.location.origin : undefined
    };
    return this.http.post<void>(`${this.apiBaseUrl}/authentication/register`, payload);
  }

  confirmEmail(dto: ConfirmEmailDto): Observable<void> {
    return this.http.post<void>(`${this.apiBaseUrl}/authentication/confirm-email`, dto);
  }

  requestPasswordReset(email: string): Observable<void> {
    return this.http.post<void>(`${this.apiBaseUrl}/authentication/forgot-password`, {
      email,
      frontendOrigin: typeof window !== 'undefined' ? window.location.origin : undefined
    });
  }

  resetPassword(dto: ResetPasswordDto): Observable<void> {
    return this.http.post<void>(`${this.apiBaseUrl}/authentication/reset-password`, dto);
  }

  startExternalLogin(provider: string): void {
    sessionStorage.setItem(this.pendingLoginKey, String(Date.now()));
    const url = `${this.config.backendOrigin}${this.apiBaseUrl}/authentication/external-login`;
    const params = new URLSearchParams({
      provider,
      returnUrl: window.location.origin
    });
    window.location.href = `${url}?${params.toString()}`;
  }

  completeExternalLogin(token: string, refreshToken?: string): boolean {
    const startedAt = Number(sessionStorage.getItem(this.pendingLoginKey));
    sessionStorage.removeItem(this.pendingLoginKey);

    if (!startedAt || Date.now() - startedAt > this.pendingLoginTtlMs) return false;

    if (refreshToken) {
      this.setTokens(token, refreshToken);
    } else {
      this.token.set(token);
    }
    return true;
  }

  logout(): void {
    const currentToken = this.getToken();
    if (currentToken) {
      this.http.post(`${this.apiBaseUrl}/authentication/logout`, null, {
        headers: { Authorization: `Bearer ${currentToken}` }
      }).subscribe({ error: () => undefined });
    }

    const currentRefreshToken = this.getRefreshToken();
    if (currentRefreshToken) {
      this.http.post(`${this.apiBaseUrl}/authentication/revoke-token`, { refreshToken: currentRefreshToken })
        .subscribe({ error: () => undefined });
    }

    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(this.tokenKey);
      localStorage.removeItem(this.refreshTokenKey);
      localStorage.removeItem(this.userKey);
    }

    this.token.set(null);
    this.refreshTokenSignal.set(null);
    this.currentUser.set(null);

    for (const cleanup of this.logoutCleanups) {
      try {
        Promise.resolve(cleanup()).catch(() => undefined);
      } catch {
      }
    }
  }
}