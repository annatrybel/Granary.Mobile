import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuthService } from '@granary/shared';
import { ProfilePreferencesService } from './profile-preferences.service';

function createUserJwt(userId: string, expSecondsFromNow: number): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(
    JSON.stringify({
      sub: userId,
      exp: Math.floor(Date.now() / 1000) + expSecondsFromNow,
    }),
  );
  return `${header}.${payload}.sig`;
}

describe('ProfilePreferencesService', () => {
  let httpMock: HttpTestingController;
  let authService: AuthService;

  beforeEach(() => {
    localStorage?.removeItem?.('granary_token');
    localStorage?.removeItem?.('granary_refresh_token');
    localStorage?.removeItem?.('granary_user');

    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    httpMock = TestBed.inject(HttpTestingController);
    authService = TestBed.inject(AuthService);
  });

  afterEach(() => {
    httpMock?.verify();
    localStorage?.removeItem?.('granary_token');
    localStorage?.removeItem?.('granary_refresh_token');
    localStorage?.removeItem?.('granary_user');
  });

  it('does not refetch GET /api/profile/me when the JWT rotates for the same authenticated user', () => {
    const userId = '11111111-1111-1111-1111-111111111111';
    authService.setTokens(createUserJwt(userId, 900), 'refresh-1');

    TestBed.inject(ProfilePreferencesService);
    TestBed.flushEffects();

    const initialReq = httpMock.expectOne('/api/profile/me');
    initialReq.flush({
      userName: 'tester',
      email: 'tester@granary.test',
      hasPassword: true,
      language: 'pl',
      darkMode: false,
    });

    // Simulate 15-minute access token rotation for the SAME user
    authService.setTokens(createUserJwt(userId, 1800), 'refresh-2');
    TestBed.flushEffects();

    httpMock.expectNone('/api/profile/me');
  });
});
