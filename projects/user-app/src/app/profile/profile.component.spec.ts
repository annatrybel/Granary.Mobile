import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService, provideTranslations, TranslationService } from '@granary/shared';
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

  it('updates AuthService.currentUser with a new object reference when saving name or diet', () => {
    const authService = TestBed.inject(AuthService);
    const initialUser = {
      id: 'user-1',
      userName: 'old_name',
      name: 'old_name',
      email: 'user@granary.test',
      hasPassword: true,
      dietId: null as string | null,
    };
    authService.saveCurrentUser(initialUser);

    const fixture = TestBed.createComponent(ProfileComponent);
    fixture.detectChanges();
    httpMock.expectOne('/api/profile/me').flush(initialUser);

    const beforeNameSave = authService.currentUser();
    fixture.componentInstance.editNameValue.set('new_name');
    fixture.componentInstance.saveName();
    httpMock.expectOne('/api/profile/update-profile').flush({});

    const afterNameSave = authService.currentUser();
    expect(afterNameSave).not.toBe(beforeNameSave);
    expect(afterNameSave?.name).toBe('new_name');

    fixture.componentInstance.updateDietaryPreference('diet-vegan');
    httpMock.expectOne('/api/profile/dietary-preference').flush(true);

    const afterDietSave = authService.currentUser();
    expect(afterDietSave).not.toBe(afterNameSave);
    expect(afterDietSave?.dietId).toBe('diet-vegan');
  });

  it('clears the dietary preference by selecting no preference', () => {
    const authService = TestBed.inject(AuthService);
    authService.saveCurrentUser({
      id: 'user-1',
      userName: 'tester',
      email: 'user@granary.test',
      dietId: 'diet-keto',
    });

    const fixture = TestBed.createComponent(ProfileComponent);
    fixture.detectChanges();
    httpMock.expectOne('/api/profile/me').flush({
      userName: 'tester',
      email: 'user@granary.test',
      dietId: 'diet-keto',
    });
    fixture.detectChanges();

    const dietPreferenceButton = (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[aria-label="Preferencje diety"]');
    expect(dietPreferenceButton).not.toBeNull();
    dietPreferenceButton?.click();
    fixture.detectChanges();

    const noPreferenceButton = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('button'),
    ).find(button => button.textContent?.includes('Brak preferencji'));
    expect(noPreferenceButton).toBeDefined();
    fixture.componentInstance.selectDietaryPreference(null);

    const request = httpMock.expectOne('/api/profile/dietary-preference');
    expect(request.request.body).toEqual({ dietId: null });
    request.flush(true);

    expect(fixture.componentInstance.selectedDietId()).toBeNull();
    expect(fixture.componentInstance.selectedDietLabel()).toBe('Brak preferencji');
    expect(authService.currentUser()?.dietId).toBeNull();
  });
});
