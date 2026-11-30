import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { firstValueFrom, Observable, of } from 'rxjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '@granary/shared';
import { adminGuard } from './admin.guard';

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
