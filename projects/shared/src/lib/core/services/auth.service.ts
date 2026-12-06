import { DestroyRef, Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Observable, firstValueFrom, from, of, throwError } from 'rxjs';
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
  private readonly destroyRef = inject(DestroyRef);
  private readonly logoutCleanups: readonly LogoutCleanupFn[] =
    inject(LOGOUT_CLEANUP, { optional: true }) ?? [];

  private readonly tokenKey = 'granary_token';
  private readonly refreshTokenKey = 'granary_refresh_token';
  private readonly userKey = 'granary_user';
  private readonly pendingLoginKey = 'granary_pending_external_login';
  private readonly pendingLoginTtlMs = 10 * 60 * 1000;
  private readonly refreshLockName = 'granary_auth_refresh_lock';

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

  constructor() {
    if (typeof window !== 'undefined') {
      const onStorage = (event: StorageEvent): void => {
        if (
          event.key === null ||
          event.key === this.tokenKey ||
          event.key === this.refreshTokenKey ||
          event.key === this.userKey
        ) {
          this.syncTokensFromStorage();
        }
      };

      window.addEventListener('storage', onStorage);
      this.destroyRef.onDestroy(() => {
        window.removeEventListener('storage', onStorage);
      });
    }
  }

  syncTokensFromStorage(): void {
    if (!this.hasUsableLocalStorage()) return;

    const storedToken = this.getStoredItem(this.tokenKey);
    const storedRefresh = this.getStoredItem(this.refreshTokenKey);
    if (storedToken !== this.token()) {
      this.token.set(storedToken);
    }
    if (storedRefresh !== this.refreshTokenSignal()) {
      this.refreshTokenSignal.set(storedRefresh);
    }
    const storedUser = this.getStoredUser();
    if (!storedToken && this.currentUser() !== null) {
      this.currentUser.set(null);
    } else if (storedUser && storedUser.id !== this.currentUser()?.id) {
      this.currentUser.set(storedUser);
    }
  }

  getToken(): string | null {
    return this.token();
  }

  getRefreshToken(): string | null {
    if (this.hasUsableLocalStorage()) {
      const stored = this.getStoredItem(this.refreshTokenKey);
      if (stored !== this.refreshTokenSignal()) {
        this.refreshTokenSignal.set(stored);
      }
    }
    return this.refreshTokenSignal();
  }

  hasUnexpiredToken(): boolean {
    return this.getUnexpiredTokenClaims() !== null;
  }

  hasRole(requiredRole: string): boolean {
    return this.hasRoleInClaims(this.getUnexpiredTokenClaims(), requiredRole);
  }

  private hasRoleInCurrentToken(requiredRole: string): boolean {
    return this.hasRoleInClaims(this.parseTokenClaims(this.getToken()), requiredRole);
  }

  private hasRoleInClaims(claims: JwtClaims | null, requiredRole: string): boolean {
    if (!requiredRole.trim() || !claims) return false;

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
    this.syncTokensFromStorage();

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
        if (this.isTransientNetworkError(err) && !!this.getRefreshToken()) {
          if (!requiredRole || this.hasRoleInCurrentToken(requiredRole)) {
            return of(true);
          }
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

  private isTransientNetworkError(err: unknown): boolean {
    return (
      err instanceof HttpErrorResponse &&
      (err.status === 0 || err.status === 502 || err.status === 503 || err.status === 504)
    );
  }

  setTokens(accessToken: string, refreshToken: string): void {
    if (this.hasUsableLocalStorage()) {
      localStorage.setItem(this.tokenKey, accessToken);
      localStorage.setItem(this.refreshTokenKey, refreshToken);
    }
    this.token.set(accessToken);
    this.refreshTokenSignal.set(refreshToken);
  }

  saveCurrentUser(user: UserProfileDto): void {
    try {
      if (this.hasUsableLocalStorage()) {
        localStorage.setItem(this.userKey, JSON.stringify(user));
      }
      this.currentUser.set(user);
    } catch (e) {
      console.error('Błąd zapisu profilu w localStorage:', e);
    }
  }

  private hasUsableLocalStorage(): boolean {
    return (
      typeof localStorage !== 'undefined' &&
      typeof localStorage.getItem === 'function' &&
      typeof localStorage.setItem === 'function' &&
      typeof localStorage.removeItem === 'function'
    );
  }

  private getStoredUser(): UserProfileDto | null {
    try {
      if (!this.hasUsableLocalStorage()) return null;
      const data = localStorage.getItem(this.userKey);
      return data ? (JSON.parse(data) as UserProfileDto) : null;
    } catch {
      return null;
    }
  }

  private getStoredItem(key: string): string | null {
    return this.hasUsableLocalStorage() ? localStorage.getItem(key) : null;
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

    this.syncTokensFromStorage();
    const tokenBeforeLock = this.getToken();
    const initialRefreshToken = this.getRefreshToken();
    if (!initialRefreshToken) {
      this.logout();
      return throwError(() => new Error('Brak tokena odświeżającego.'));
    }

    const executeRefresh = (): Observable<AuthResponseDto> => {
      const latestRefreshToken = this.hasUsableLocalStorage()
        ? this.getStoredItem(this.refreshTokenKey)
        : initialRefreshToken;
      if (!latestRefreshToken) {
        this.logout();
        return throwError(() => new Error('Brak tokena odświeżającego.'));
      }

      return this.http.post<AuthResponseDto>(`${this.apiBaseUrl}/authentication/refresh-token`, {
        refreshToken: latestRefreshToken
      }).pipe(
        tap(response => {
          this.setTokens(response.token, response.refreshToken);
        }),
        catchError(err => {
          if (this.isAuthRejectionError(err)) {
            this.logout();
          }
          return throwError(() => err);
        })
      );
    };

    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    const refreshSource$: Observable<AuthResponseDto> =
      locks && typeof locks.request === 'function'
        ? from(
            (async (): Promise<AuthResponseDto> => {
              const result = await locks.request(this.refreshLockName, async () => {
                this.syncTokensFromStorage();
                const currentToken = this.getToken();
                const currentRefresh = this.getRefreshToken();
                if (currentToken && currentToken !== tokenBeforeLock && currentRefresh) {
                  return { token: currentToken, refreshToken: currentRefresh };
                }
                return firstValueFrom(executeRefresh());
              });
              return result as AuthResponseDto;
            })()
          )
        : executeRefresh();

    this.refreshInProgress$ = refreshSource$.pipe(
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

    if (this.hasUsableLocalStorage()) {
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
