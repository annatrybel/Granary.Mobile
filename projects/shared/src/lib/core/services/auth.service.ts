import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, of, throwError } from 'rxjs';
import { tap, catchError, shareReplay, finalize, map } from 'rxjs/operators';
import { API_BASE_URL } from '../tokens/api-base-url.token';
import { LOGOUT_CLEANUP, LogoutCleanupFn } from '../tokens/logout-cleanup.token';
import {
  LoginDto,
  RegisterDto,
  AuthResponseDto,
  ResetPasswordDto,
} from '../../models/auth.models';
import { UserProfileDto } from '../../models/profile.models';

type JwtClaims = Readonly<Record<string, unknown>>;

const JWT_CLAIM_KEYS = {
  id: [
    'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier',
    'sub',
    'nameid',
  ],
  role: [
    'role',
    'roles',
    'http://schemas.microsoft.com/ws/2008/06/identity/claims/role',
    'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/role',
  ],
} as const;

function isJwtClaims(value: unknown): value is JwtClaims {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function decodeBase64UrlUtf8(base64Url: string): string {
  const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return typeof TextDecoder !== 'undefined'
    ? new TextDecoder().decode(bytes)
    : binary;
}

@Injectable({
  providedIn: 'root'
})
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);
  private readonly logoutCleanups: readonly LogoutCleanupFn[] =
    inject(LOGOUT_CLEANUP, { optional: true }) ?? [];

  private readonly tokenKey = 'granary_token';
  private readonly refreshTokenKey = 'granary_refresh_token';
  private readonly userKey = 'granary_user';
  private readonly pendingLoginKey = 'granary_pending_external_login';
  private readonly pendingLoginTtlMs = 10 * 60 * 1000;

  private readonly _sessionId = signal(0);
  readonly sessionId = this._sessionId.asReadonly();

  readonly token = signal<string | null>(this.getStoredItem(this.tokenKey));
  readonly refreshTokenSignal = signal<string | null>(this.getStoredItem(this.refreshTokenKey));
  readonly isAuthenticated = computed<boolean>(() => !!this.token());
  readonly currentUser = signal<UserProfileDto | null>(this.getStoredUser());
  readonly currentUserId = computed<string | null>(() => {
    const claims = this.parseTokenClaims(this.token());
    if (!claims) return null;

    for (const key of JWT_CLAIM_KEYS.id) {
      const value = claims[key];
      if (typeof value === 'string' && value.trim().length > 0) {
        return value.trim();
      }
    }

    return null;
  });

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

    const roleClaims = JWT_CLAIM_KEYS.role.map((key) => claims[key]);

    const roles = roleClaims.flatMap(value =>
      typeof value === 'string'
        ? [value]
        : Array.isArray(value)
          ? value.filter((role): role is string => typeof role === 'string')
          : []
    );

    return roles.some(role => role.toLowerCase() === requiredRole.trim().toLowerCase());
  }

  private getUnexpiredTokenClaims(): JwtClaims | null {
    const tokenClaims = this.parseTokenClaims(this.getToken());
    if (!tokenClaims) return null;

    const expiration = tokenClaims['exp'];
    return typeof expiration === 'number' &&
      Number.isFinite(expiration) &&
      expiration * 1000 > Date.now()
      ? tokenClaims
      : null;
  }

  private parseTokenClaims(token: string | null): JwtClaims | null {
    if (!token) return null;

    const parts = token.split('.');
    if (parts.length !== 3 || parts.some(part => !part)) return null;

    try {
      const parsed: unknown = JSON.parse(decodeBase64UrlUtf8(parts[1]));
      return isJwtClaims(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  ensureValidSession(requiredRole?: string): Observable<boolean> {
    if (this.hasUnexpiredToken()) {
      if (!requiredRole || this.hasRole(requiredRole)) {
        return of(true);
      }
      this.logout();
      return of(false);
    }

    if (!this.getRefreshToken()) {
      if (this.getToken()) {
        this.logout();
      }
      return of(false);
    }

    if (!requiredRole && typeof navigator !== 'undefined' && navigator.onLine === false) {
      return of(true);
    }

    return this.refreshToken().pipe(
      map(() => {
        if (!requiredRole || this.hasRole(requiredRole)) {
          return true;
        }
        this.logout();
        return false;
      }),
      catchError((err: unknown) => {
        if (!requiredRole && !this.isAuthRejectionError(err) && !!this.getRefreshToken()) {
          return of(true);
        }
        return of(false);
      })
    );
  }

  private isAuthRejectionError(err: unknown): boolean {
    return (
      err instanceof HttpErrorResponse &&
      (err.status === 400 || err.status === 401 || err.status === 403)
    );
  }

  setTokens(accessToken: string, refreshToken: string): void {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(this.tokenKey, accessToken);
      localStorage.setItem(this.refreshTokenKey, refreshToken);
    }
    this.token.set(accessToken);
    this.refreshTokenSignal.set(refreshToken);
  }

  saveCurrentUser(user: UserProfileDto): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(this.userKey, JSON.stringify(user));
      }
      this.currentUser.set(user);
    } catch (e) {
      console.error('Błąd zapisu profilu w localStorage:', e);
    }
  }

  private getStoredUser(): UserProfileDto | null {
    try {
      if (typeof localStorage === 'undefined') return null;
      const data = localStorage.getItem(this.userKey);
      return data ? (JSON.parse(data) as UserProfileDto) : null;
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
          this._sessionId.update(id => id + 1);
          this.setTokens(response.token, response.refreshToken);
        }
      })
    );
  }

  adminLogin(credentials: LoginDto): Observable<AuthResponseDto> {
    return this.http.post<AuthResponseDto>(`${this.apiBaseUrl}/authentication/admin-login`, credentials).pipe(
      tap(response => {
        if (response?.token && response?.refreshToken) {
          this._sessionId.update(id => id + 1);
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
        if (this.isAuthRejectionError(err)) {
          this.logout();
        }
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
    return this.http.post<void>(`${this.apiBaseUrl}/authentication/register`, { email: dto.email });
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
    const url = `${this.apiBaseUrl}/authentication/external-login`;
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

    this._sessionId.update(id => id + 1);
    if (refreshToken) {
      this.setTokens(token, refreshToken);
    } else {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(this.tokenKey, token);
      }
      this.token.set(token);
    }
    return true;
  }

  logout(): void {
    const currentRefreshToken = this.getRefreshToken();
    this._sessionId.update(id => id + 1);

    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(this.tokenKey);
      localStorage.removeItem(this.refreshTokenKey);
      localStorage.removeItem(this.userKey);
    }

    this.token.set(null);
    this.refreshTokenSignal.set(null);
    this.currentUser.set(null);

    if (currentRefreshToken) {
      this.http.post(`${this.apiBaseUrl}/authentication/revoke-token`, { refreshToken: currentRefreshToken })
        .subscribe({ error: () => undefined });
    }

    for (const cleanup of this.logoutCleanups) {
      try {
        Promise.resolve(cleanup()).catch(() => undefined);
      } catch {
      }
    }
  }
}
