import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { firstValueFrom, Observable, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '@granary/shared';
import { adminGuard } from './admin.guard';

function createJwt(expOffsetSeconds: number, role?: string): string {
  const encode = (obj: Record<string, unknown>) =>
    btoa(JSON.stringify(obj)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const payload: Record<string, unknown> = {
    sub: 'admin-1',
    exp: Math.floor(Date.now() / 1000) + expOffsetSeconds,
  };
  if (role) payload['role'] = role;
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.sig`;
}

describe('adminGuard', () => {
  const authService = {
    ensureValidSession: vi.fn(),
  };

  beforeEach(() => {
    authService.ensureValidSession.mockReset();

    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AuthService, useValue: authService },
      ],
    });
  });

  it('allows users with a valid Administrator session', async () => {
    authService.ensureValidSession.mockReturnValue(of(true));

    const result$ = TestBed.runInInjectionContext(() => adminGuard(
      {} as Parameters<typeof adminGuard>[0],
      {} as Parameters<typeof adminGuard>[1],
    )) as Observable<boolean | UrlTree>;

    const result = await firstValueFrom(result$);
    expect(authService.ensureValidSession).toHaveBeenCalledWith('Administrator');
    expect(result).toBe(true);
  });

  it('redirects to /login when the Administrator session is invalid', async () => {
    authService.ensureValidSession.mockReturnValue(of(false));

    const result$ = TestBed.runInInjectionContext(() => adminGuard(
      {} as Parameters<typeof adminGuard>[0],
      {} as Parameters<typeof adminGuard>[1],
    )) as Observable<boolean | UrlTree>;
    const router = TestBed.inject(Router);

    const result = await firstValueFrom(result$);
    expect(authService.ensureValidSession).toHaveBeenCalledWith('Administrator');
    expect(router.serializeUrl(result as UrlTree)).toBe('/login');
  });
});

describe('adminGuard transient error resilience', () => {
  let httpMock: HttpTestingController;
  let realAuthService: AuthService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    httpMock = TestBed.inject(HttpTestingController);
    realAuthService = TestBed.inject(AuthService);
  });

  it('keeps Administrator access on transient 502/503 refresh errors instead of redirecting to /login', async () => {
    realAuthService.setTokens(createJwt(-120, 'Administrator'), 'refresh-admin-1');

    const resultPromise = firstValueFrom(
      TestBed.runInInjectionContext(() => adminGuard(
        {} as Parameters<typeof adminGuard>[0],
        {} as Parameters<typeof adminGuard>[1],
      )) as Observable<boolean | UrlTree>,
    );

    const refreshReq = httpMock.expectOne('/api/authentication/refresh-token');
    refreshReq.flush({}, { status: 502, statusText: 'Bad Gateway' });

    expect(await resultPromise).toBe(true);
    httpMock.verify();
  });

  it('redirects Administrator to /login when refresh is rejected with 401', async () => {
    realAuthService.setTokens(createJwt(-120, 'Administrator'), 'refresh-admin-2');
    const router = TestBed.inject(Router);

    const resultPromise = firstValueFrom(
      TestBed.runInInjectionContext(() => adminGuard(
        {} as Parameters<typeof adminGuard>[0],
        {} as Parameters<typeof adminGuard>[1],
      )) as Observable<boolean | UrlTree>,
    );

    const refreshReq = httpMock.expectOne('/api/authentication/refresh-token');
    refreshReq.flush({}, { status: 401, statusText: 'Unauthorized' });
    httpMock.expectOne('/api/authentication/revoke-token').flush({});

    const result = await resultPromise;
    expect(router.serializeUrl(result as UrlTree)).toBe('/login');
    httpMock.verify();
  });
});
