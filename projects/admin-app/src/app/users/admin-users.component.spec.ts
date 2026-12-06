import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  API_BASE_URL,
  AuthService,
  provideTranslations,
  TranslationService,
} from '@granary/shared';
import { AdminUsersComponent } from './admin-users.component';

function makeUtf8Jwt(payload: Record<string, unknown>): string {
  const encodeBase64Url = (input: string): string => {
    const bytes = new TextEncoder().encode(input);
    let binary = '';
    for (const byte of bytes) {
      binary += String.fromCharCode(byte);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  };

  const header = encodeBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = encodeBase64Url(JSON.stringify(payload));
  return `${header}.${body}.sig`;
}

function getElement(root: unknown): HTMLElement {
  if (!(root instanceof HTMLElement)) {
    throw new Error('Expected component fixture root to be an HTMLElement');
  }
  return root;
}

function queryButtons(root: Element, selector = 'button'): HTMLButtonElement[] {
  return Array.from(root.querySelectorAll(selector)).filter(
    (el): el is HTMLButtonElement => el instanceof HTMLButtonElement,
  );
}

describe('AdminUsersComponent', () => {
  let httpMock: HttpTestingController;
  let authService: AuthService;

  const currentAdminId = '11111111-1111-1111-1111-111111111111';
  const otherUserId = '22222222-2222-2222-2222-222222222222';
  const lockedUserId = '33333333-3333-3333-3333-333333333333';

  const flushUsersList = (): void => {
    httpMock.expectOne('/api/adminPanel/users/roles').flush([
      { id: 'r1', name: 'Admin' },
      { id: 'r2', name: 'User' },
    ]);
    httpMock.expectOne('/api/adminPanel/users/get-all-users?page=1&pageSize=10').flush({
      items: [
        {
          userId: currentAdminId,
          userName: 'Łukasz',
          email: 'admin@granary.local',
          roleId: 'r1',
          roleName: 'Admin',
          isLocked: false,
          emailConfirmed: true,
        },
        {
          userId: otherUserId,
          userName: 'alice',
          email: 'alice@granary.local',
          roleId: 'r2',
          roleName: 'User',
          isLocked: false,
          emailConfirmed: true,
        },
        {
          userId: lockedUserId,
          userName: 'bob',
          email: 'bob@granary.local',
          roleId: 'r2',
          roleName: 'User',
          isLocked: true,
          emailConfirmed: true,
        },
      ],
      totalCount: 3,
    });
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AdminUsersComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: '/api' },
        provideTranslations({
          pl: () => import('../i18n/pl.json'),
          en: () => import('../i18n/en.json'),
        }),
      ],
    }).compileComponents();

    await TestBed.inject(TranslationService).init();
    authService = TestBed.inject(AuthService);
    authService.token.set(
      makeUtf8Jwt({
        'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/nameidentifier': currentAdminId,
        unique_name: 'Łukasz Żółć',
        exp: Math.floor(Date.now() / 1000) + 3600,
      }),
    );
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('disables lock button for the current admin (nameidentifier + UTF-8 JWT) and confirms lock/unlock via modal', () => {
    const fixture = TestBed.createComponent(AdminUsersComponent);
    fixture.detectChanges();
    flushUsersList();
    fixture.detectChanges();

    const root = getElement(fixture.nativeElement);
    const rows = Array.from(root.querySelectorAll('tbody tr'));
    expect(rows.length).toBe(3);

    const selfDisabledButtons = queryButtons(rows[0], 'button[disabled]');
    expect(selfDisabledButtons.length).toBe(1);
    expect(selfDisabledButtons[0].disabled).toBe(true);
    expect(selfDisabledButtons[0].parentElement?.getAttribute('title')).toBeTruthy();

    // Lock other active user via confirm modal
    const otherButtons = queryButtons(rows[1]);
    const otherLockBtn = otherButtons[otherButtons.length - 1];
    expect(otherLockBtn.disabled).toBe(false);
    otherLockBtn.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.userToToggleLock()?.userId).toBe(otherUserId);
    expect(root.querySelector('app-confirm-modal')).not.toBeNull();
    httpMock.expectNone(`/api/adminPanel/users/lock-user/${otherUserId}`);

    fixture.componentInstance.confirmToggleLock();
    httpMock.expectOne(`/api/adminPanel/users/lock-user/${otherUserId}`).flush({});
    fixture.detectChanges();

    const updatedOther = fixture.componentInstance.users().find((u) => u.userId === otherUserId);
    expect(updatedOther?.isLocked).toBe(true);

    // Unlock locked user via confirm modal
    const lockedButtons = queryButtons(rows[2]);
    const unlockBtn = lockedButtons[lockedButtons.length - 1];
    unlockBtn.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.userToToggleLock()?.userId).toBe(lockedUserId);
    fixture.componentInstance.confirmToggleLock();
    httpMock.expectOne(`/api/adminPanel/users/unlock-user/${lockedUserId}`).flush({});
    fixture.detectChanges();

    const updatedLocked = fixture.componentInstance.users().find((u) => u.userId === lockedUserId);
    expect(updatedLocked?.isLocked).toBe(false);
  });

  it('renders an inline role="alert" error banner when locking fails', () => {
    const fixture = TestBed.createComponent(AdminUsersComponent);
    fixture.detectChanges();
    flushUsersList();
    fixture.detectChanges();

    const root = getElement(fixture.nativeElement);
    const rows = Array.from(root.querySelectorAll('tbody tr'));
    const otherButtons = queryButtons(rows[1]);
    otherButtons[otherButtons.length - 1].click();
    fixture.detectChanges();

    fixture.componentInstance.confirmToggleLock();
    httpMock
      .expectOne(`/api/adminPanel/users/lock-user/${otherUserId}`)
      .flush({ detail: 'Server failed to lock user' }, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    const alertBanner = root.querySelector('[role="alert"]');
    expect(alertBanner).toBeInstanceOf(HTMLElement);
    expect(alertBanner?.textContent).toContain('Server failed to lock user');
  });

  it('renders localized role labels in both Polish ("Użytkownik") and English ("User")', async () => {
    const translationService = TestBed.inject(TranslationService);
    await translationService.setLanguage('pl', false);

    const fixture = TestBed.createComponent(AdminUsersComponent);
    fixture.detectChanges();
    flushUsersList();
    fixture.detectChanges();

    const root = getElement(fixture.nativeElement);
    expect(root.querySelectorAll('tbody tr')[1]?.textContent ?? '').toContain('Użytkownik');

    await translationService.setLanguage('en', false);
    fixture.detectChanges();

    expect(root.querySelectorAll('tbody tr')[1]?.textContent ?? '').toContain('User');
  });
});
