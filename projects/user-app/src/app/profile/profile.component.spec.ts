import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { provideTranslations, TranslationService } from '@granary/shared';
import { PushNotificationService } from '../core/services/push-notification.service';
import { RecipeService } from '../recipes/services/recipe.service';
import { ProfileComponent } from './profile.component';

describe('ProfileComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [ProfileComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslations({
          pl: () => import('../i18n/pl.json'),
          en: () => import('../i18n/en.json'),
        }),
        {
          provide: PushNotificationService,
          useValue: {
            isSupported: false,
            isSubscribed: signal(false),
            permission: signal('default'),
            syncWithBackend: vi.fn().mockResolvedValue(undefined),
            syncIfGranted: vi.fn().mockResolvedValue(undefined),
            subscribe: vi.fn().mockResolvedValue(false),
            unsubscribe: vi.fn().mockResolvedValue(undefined),
          },
        },
        {
          provide: RecipeService,
          useValue: {
            getDiets: vi.fn().mockReturnValue(of([])),
          },
        },
      ],
    });

    const translationService = TestBed.inject(TranslationService);
    await translationService.init();
    await translationService.setLanguage('pl', false);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('displays a "Ustaw hasło" action for users registered via Google (hasPassword = false)', () => {
    const fixture = TestBed.createComponent(ProfileComponent);
    fixture.detectChanges();

    const profileReq = httpMock.expectOne('/api/profile/me');
    profileReq.flush({
      userName: 'google_user',
      email: 'google@granary.test',
      hasPassword: false,
      language: 'pl',
      darkMode: false,
      expiryNotifications: true,
    });
    fixture.detectChanges();

    const text = (fixture.nativeElement as HTMLElement).textContent ?? '';
    expect(text.toLowerCase()).toContain('ustaw hasło');
  });
});
