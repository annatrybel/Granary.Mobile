import {
  HttpClient,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../services/auth.service';
import { TranslationService } from '../services/translation.service';
import { AUTH_LOGIN_ROUTE } from '../tokens/auth-login-route.token';
import { LOGOUT_CLEANUP } from '../tokens/logout-cleanup.token';
import { authInterceptor } from './auth.interceptor';

function createJwt(expSecondsFromNow: number, role?: string): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(
    JSON.stringify({
      exp: Math.floor(Date.now() / 1000) + expSecondsFromNow,
      ...(role ? { role } : {}),
    }),
  );
  return `${header}.${payload}.sig`;
}

describe('authInterceptor', () => {
  let httpTestingController: HttpTestingController;
  let httpClient: HttpClient;
  let authService: AuthService;
  let router: Router;
  let logoutCleanupSpy: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    localStorage?.removeItem?.('granary_token');
    localStorage?.removeItem?.('granary_refresh_token');
    logoutCleanupSpy = vi.fn();

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AUTH_LOGIN_ROUTE, useValue: '/auth' },
        { provide: LOGOUT_CLEANUP, multi: true, useValue: logoutCleanupSpy },
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });

    const translationService = TestBed.inject(TranslationService);
    await translationService.setLanguage('pl', false);

    httpClient = TestBed.inject(HttpClient);
    httpTestingController = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
    router = TestBed.inject(Router);
  });

  afterEach(() => {
    httpTestingController.verify();
    localStorage?.removeItem?.('granary_token');
    localStorage?.removeItem?.('granary_refresh_token');
    localStorage?.removeItem?.('granary_lang');
  });

  it('adds the saved bearer token and Accept-Language header without polluting URLs with ?lang=', () => {
    authService.setTokens('test-access-token', 'test-refresh-token');

    httpClient.get('/api/profile/me').subscribe();

    const request = httpTestingController.expectOne('/api/profile/me');
    expect(request.request.headers.get('Authorization')).toBe(
      'Bearer test-access-token',
    );
    expect(request.request.headers.get('Accept-Language')).toBe('pl');
    expect(request.request.params.has('lang')).toBe(false);
    request.flush({});
  });

  it('refreshes the token on 401 and retries the original request once', () => {
    authService.setTokens('expired-access-token', 'valid-refresh-token');
    let result: unknown;

    httpClient.get('/api/profile/me').subscribe(res => (result = res));

    const firstReq = httpTestingController.expectOne('/api/profile/me');
    firstReq.flush({ detail: 'Unauthorized' }, { status: 401, statusText: 'Unauthorized' });

    const refreshReq = httpTestingController.expectOne('/api/authentication/refresh-token');
    expect(refreshReq.request.body).toEqual({ refreshToken: 'valid-refresh-token' });
    refreshReq.flush({ token: 'fresh-access-token', refreshToken: 'fresh-refresh-token' });

    const retriedReq = httpTestingController.expectOne('/api/profile/me');
    expect(retriedReq.request.headers.get('Authorization')).toBe('Bearer fresh-access-token');
    retriedReq.flush({ id: 'u1' });

    expect(result).toEqual({ id: 'u1' });
    expect(authService.getToken()).toBe('fresh-access-token');
    expect(authService.getRefreshToken()).toBe('fresh-refresh-token');
  });

  it('logs out and redirects when token refresh fails on 401', () => {
    authService.setTokens('expired-access-token', 'revoked-refresh-token');
    const navSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    let failed = false;

    httpClient.get('/api/profile/me').subscribe({
      error: () => {
        failed = true;
      },
    });

    const firstReq = httpTestingController.expectOne('/api/profile/me');
    firstReq.flush({}, { status: 401, statusText: 'Unauthorized' });

    const refreshReq = httpTestingController.expectOne('/api/authentication/refresh-token');
    refreshReq.flush({}, { status: 401, statusText: 'Unauthorized' });

    const revokeReq = httpTestingController.expectOne('/api/authentication/revoke-token');
    revokeReq.flush({});

    expect(failed).toBe(true);
    expect(authService.getToken()).toBeNull();
    expect(logoutCleanupSpy).toHaveBeenCalledOnce();
    expect(navSpy).toHaveBeenCalledWith('/auth');
  });

  it('preserves session and does not wipe IndexedDB or redirect when refresh fails offline', () => {
    authService.setTokens('expired-access-token', 'valid-refresh-token');
    const navSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    let errorStatus: number | undefined;

    httpClient.get('/api/profile/me').subscribe({
      error: err => {
        errorStatus = err.status;
      },
    });

    const firstReq = httpTestingController.expectOne('/api/profile/me');
    firstReq.flush({}, { status: 401, statusText: 'Unauthorized' });

    const refreshReq = httpTestingController.expectOne('/api/authentication/refresh-token');
    refreshReq.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });

    expect(errorStatus).toBe(0);
    expect(authService.getToken()).toBe('expired-access-token');
    expect(authService.getRefreshToken()).toBe('valid-refresh-token');
    expect(logoutCleanupSpy).not.toHaveBeenCalled();
    expect(navSpy).not.toHaveBeenCalled();
  });

  it('preserves session on transient 503 during token refresh', () => {
    authService.setTokens('expired-access-token', 'valid-refresh-token');
    const navSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    let errorStatus: number | undefined;

    httpClient.get('/api/profile/me').subscribe({
      error: err => {
        errorStatus = err.status;
      },
    });

    const firstReq = httpTestingController.expectOne('/api/profile/me');
    firstReq.flush({}, { status: 401, statusText: 'Unauthorized' });

    const refreshReq = httpTestingController.expectOne('/api/authentication/refresh-token');
    refreshReq.flush({}, { status: 503, statusText: 'Service Unavailable' });

    expect(errorStatus).toBe(503);
    expect(authService.getToken()).toBe('expired-access-token');
    expect(authService.getRefreshToken()).toBe('valid-refresh-token');
    expect(logoutCleanupSpy).not.toHaveBeenCalled();
    expect(navSpy).not.toHaveBeenCalled();
  });

  it('allows offline user navigation via ensureValidSession without wiping tokens when refresh fails with status 0', async () => {
    const expiredJwt = createJwt(-60);
    authService.setTokens(expiredJwt, 'valid-refresh-token');

    const checkPromise = firstValueFrom(authService.ensureValidSession());

    const refreshReq = httpTestingController.expectOne('/api/authentication/refresh-token');
    refreshReq.error(new ProgressEvent('error'), { status: 0, statusText: 'Unknown Error' });

    expect(await checkPromise).toBe(true);
    expect(authService.getRefreshToken()).toBe('valid-refresh-token');
    expect(logoutCleanupSpy).not.toHaveBeenCalled();
  });

  it('preserves admin ensureValidSession on transient network errors (0/502/503) when token carries Administrator claim', async () => {
    const expiredAdminJwt = createJwt(-60, 'Administrator');
    authService.setTokens(expiredAdminJwt, 'valid-refresh-token');

    const checkPromise = firstValueFrom(authService.ensureValidSession('Administrator'));

    const refreshReq = httpTestingController.expectOne('/api/authentication/refresh-token');
    refreshReq.flush({}, { status: 503, statusText: 'Service Unavailable' });

    expect(await checkPromise).toBe(true);
    expect(authService.getRefreshToken()).toBe('valid-refresh-token');
    expect(logoutCleanupSpy).not.toHaveBeenCalled();
  });

  it('denies admin ensureValidSession on 401 rejection and wipes session', async () => {
    const expiredAdminJwt = createJwt(-60, 'Administrator');
    authService.setTokens(expiredAdminJwt, 'valid-refresh-token');

    const checkPromise = firstValueFrom(authService.ensureValidSession('Administrator'));

    const refreshReq = httpTestingController.expectOne('/api/authentication/refresh-token');
    refreshReq.flush({}, { status: 401, statusText: 'Unauthorized' });

    expect(await checkPromise).toBe(false);
    expect(authService.getRefreshToken()).toBeNull();
    expect(logoutCleanupSpy).toHaveBeenCalledTimes(1);
    httpTestingController.expectOne('/api/authentication/revoke-token').flush({});
  });

  it('does not attempt refresh on authentication endpoints', () => {
    authService.setTokens('access-token', 'refresh-token');
    let status = 0;

    httpClient.post('/api/authentication/login', { identifier: 'a', password: 'b' }).subscribe({
      error: err => (status = err.status),
    });

    const loginReq = httpTestingController.expectOne('/api/authentication/login');
    loginReq.flush({}, { status: 401, statusText: 'Unauthorized' });

    expect(status).toBe(401);
  });

  it('uses TranslationService.currentLang() signal instead of raw localStorage', async () => {
    const translationService = TestBed.inject(TranslationService);
    await translationService.setLanguage('en', false);
    localStorage?.removeItem?.('granary_lang');

    httpClient.get('/api/recipes').subscribe();

    const req = httpTestingController.expectOne('/api/recipes');
    expect(req.request.headers.get('Accept-Language')).toBe('en');
    expect(req.request.params.has('lang')).toBe(false);
    req.flush({});
  });

  it('sends Accept-Language header without ?lang= on admin routes', async () => {
    const translationService = TestBed.inject(TranslationService);
    await translationService.setLanguage('en', false);

    httpClient.get('/api/admin/catalog-products').subscribe();
    httpClient.get('/api/adminPanel/users').subscribe();

    const catalogReq = httpTestingController.expectOne('/api/admin/catalog-products');
    expect(catalogReq.request.headers.get('Accept-Language')).toBe('en');
    expect(catalogReq.request.params.has('lang')).toBe(false);
    catalogReq.flush({});

    const usersReq = httpTestingController.expectOne('/api/adminPanel/users');
    expect(usersReq.request.headers.get('Accept-Language')).toBe('en');
    expect(usersReq.request.params.has('lang')).toBe(false);
    usersReq.flush({});
  });

  it('does not attach expired Authorization header when calling /api/authentication/refresh-token', () => {
    authService.setTokens('expired-access-token', 'valid-refresh-token');

    httpClient.get('/api/profile/me').subscribe();

    const firstReq = httpTestingController.expectOne('/api/profile/me');
    firstReq.flush({}, { status: 401, statusText: 'Unauthorized' });

    const refreshReq = httpTestingController.expectOne('/api/authentication/refresh-token');
    expect(refreshReq.request.headers.has('Authorization')).toBe(false);
    refreshReq.flush({ token: 'fresh-access-token', refreshToken: 'fresh-refresh-token' });

    const retryReq = httpTestingController.expectOne('/api/profile/me');
    expect(retryReq.request.headers.get('Authorization')).toBe('Bearer fresh-access-token');
    retryReq.flush({ ok: true });
  });

  it('reuses the already-refreshed token when a second concurrent 401 arrives right after refresh completes', () => {
    authService.setTokens('expired-access-token', 'refresh-token-1');

    const results: unknown[] = [];
    httpClient.get('/api/profile/me').subscribe(r => results.push(r));
    httpClient.get('/api/pantry').subscribe(r => results.push(r));

    const profileReq = httpTestingController.expectOne('/api/profile/me');
    const pantryReq = httpTestingController.expectOne('/api/pantry');

    // First request fails with 401 and finishes refresh completely
    profileReq.flush({}, { status: 401, statusText: 'Unauthorized' });
    const refreshReq = httpTestingController.expectOne('/api/authentication/refresh-token');
    expect(refreshReq.request.body).toEqual({ refreshToken: 'refresh-token-1' });
    refreshReq.flush({ token: 'fresh-access-token', refreshToken: 'refresh-token-2' });

    const retriedProfile = httpTestingController.expectOne('/api/profile/me');
    retriedProfile.flush({ profile: true });

    // Second request (sent with the old expired token) returns 401 milliseconds later — must NOT trigger a second refresh!
    pantryReq.flush({}, { status: 401, statusText: 'Unauthorized' });
    httpTestingController.expectNone('/api/authentication/refresh-token');

    const retriedPantry = httpTestingController.expectOne('/api/pantry');
    expect(retriedPantry.request.headers.get('Authorization')).toBe('Bearer fresh-access-token');
    retriedPantry.flush({ pantry: true });

    expect(results).toEqual([{ profile: true }, { pantry: true }]);
  });

  it('reads rotated refresh token from localStorage (cross-tab update) instead of replaying a revoked signal value', () => {
    const store = new Map<string, string>();
    const storageMock: Storage = {
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
      getItem: (key: string) => store.get(key) ?? null,
      key: (index: number) => Array.from(store.keys())[index] ?? null,
      removeItem: (key: string) => {
        store.delete(key);
      },
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };
    const originalStorageDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    Object.defineProperty(globalThis, 'localStorage', { value: storageMock, configurable: true });

    try {
      authService.setTokens('expired-access-token', 'old-tab-refresh-token');

      // Another browser tab rotates the refresh token in shared localStorage
      storageMock.setItem('granary_refresh_token', 'newer-other-tab-refresh-token');
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'granary_refresh_token',
          oldValue: 'old-tab-refresh-token',
          newValue: 'newer-other-tab-refresh-token',
        }),
      );

      httpClient.get('/api/profile/me').subscribe();

      const firstReq = httpTestingController.expectOne('/api/profile/me');
      firstReq.flush({}, { status: 401, statusText: 'Unauthorized' });

      const refreshReq = httpTestingController.expectOne('/api/authentication/refresh-token');
      expect(refreshReq.request.body).toEqual({ refreshToken: 'newer-other-tab-refresh-token' });
      refreshReq.flush({ token: 'fresh-access-token', refreshToken: 'refresh-token-3' });

      httpTestingController.expectOne('/api/profile/me').flush({ ok: true });
    } finally {
      if (originalStorageDescriptor) {
        Object.defineProperty(globalThis, 'localStorage', originalStorageDescriptor);
      }
    }
  });
});
