import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { API_BASE_URL, provideTranslations, TranslationService } from '@granary/shared';
import { AdminTranslationSyncService, AiTranslationSyncStatus } from './admin-translation-sync.service';

const BASE_STATUS: AiTranslationSyncStatus = {
  jobId: 'job-1',
  state: 'Running',
  currentStage: 'products',
  productsCount: 1,
  categoriesCount: 0,
  dietsCount: 0,
  recipesCount: 0,
  totalCount: 1,
  message: null,
  errors: [],
  startedAtUtc: '2026-01-01T00:00:00Z',
  completedAtUtc: null,
};

describe('AdminTranslationSyncService', () => {
  let service: AdminTranslationSyncService;
  let httpMock: HttpTestingController;
  let storage: Map<string, string>;

  beforeEach(async () => {
    vi.useFakeTimers();
    storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
      removeItem: (key: string) => {
        storage.delete(key);
      },
      clear: () => {
        storage.clear();
      },
    });

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: '/api' },
        provideTranslations({
          pl: () => import('../../i18n/pl.json'),
          en: () => import('../../i18n/en.json'),
        }),
      ],
    });

    await TestBed.inject(TranslationService).init();
    service = TestBed.inject(AdminTranslationSyncService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    service.reset();
    httpMock.verify();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('recovers from transient polling errors without wedging isRunning', () => {
    service.triggerSync();

    httpMock.expectOne('/api/translations/sync-ai').flush({ ...BASE_STATUS, state: 'Queued' });
    expect(service.isRunning()).toBe(true);

    // Transient poll failure 1
    vi.advanceTimersByTime(2000);
    httpMock
      .expectOne('/api/translations/sync-ai/status')
      .flush('Service Unavailable', { status: 503, statusText: 'Service Unavailable' });
    expect(service.isRunning()).toBe(true);
    expect(service.errorMessage()).toBeNull();

    // Next poll succeeds and completes
    vi.advanceTimersByTime(2000);
    httpMock
      .expectOne('/api/translations/sync-ai/status')
      .flush({ ...BASE_STATUS, state: 'Completed', currentStage: null });

    expect(service.isRunning()).toBe(false);
    expect(service.status()?.state).toBe('Completed');

    // No further polling after completion
    vi.advanceTimersByTime(6000);
    httpMock.expectNone('/api/translations/sync-ai/status');
  });

  it('stops polling, unwedges isRunning, and shows error after repeated poll failures', () => {
    service.triggerSync();
    httpMock.expectOne('/api/translations/sync-ai').flush(BASE_STATUS);
    expect(service.isRunning()).toBe(true);

    for (let i = 0; i < 3; i++) {
      vi.advanceTimersByTime(2000);
      httpMock
        .expectOne('/api/translations/sync-ai/status')
        .flush('Bad Gateway', { status: 502, statusText: 'Bad Gateway' });
    }

    expect(service.isRunning()).toBe(false);
    expect(service.status()).toBeNull();
    expect(service.errorMessage()).toBeTruthy();

    vi.advanceTimersByTime(6000);
    httpMock.expectNone('/api/translations/sync-ai/status');
  });

  it('stops polling and clears state on reset()', () => {
    service.triggerSync();
    httpMock.expectOne('/api/translations/sync-ai').flush(BASE_STATUS);
    expect(service.isRunning()).toBe(true);

    service.reset();

    expect(service.isRunning()).toBe(false);
    expect(service.status()).toBeNull();
    expect(service.errorMessage()).toBeNull();

    vi.advanceTimersByTime(6000);
    httpMock.expectNone('/api/translations/sync-ai/status');
  });

  it('auto-hides a Completed banner after 6s and keeps it hidden across page reload', () => {
    service.triggerSync();
    httpMock.expectOne('/api/translations/sync-ai').flush({ ...BASE_STATUS, state: 'Queued' });

    vi.advanceTimersByTime(2000);
    httpMock
      .expectOne('/api/translations/sync-ai/status')
      .flush({ ...BASE_STATUS, state: 'Completed', currentStage: null });

    expect(service.showBanner()).toBe(true);

    vi.advanceTimersByTime(6000);
    expect(service.showBanner()).toBe(false);

    // Simulate page refresh calling loadStatus() for the same completed job
    service.reset();
    service.loadStatus();
    httpMock
      .expectOne('/api/translations/sync-ai/status')
      .flush({ ...BASE_STATUS, state: 'Completed', currentStage: null });

    expect(service.showBanner()).toBe(false);
  });

  it('does not auto-hide CompletedWithErrors, remembers manual dismissal on refresh, and shows a new job', () => {
    service.loadStatus();
    httpMock
      .expectOne('/api/translations/sync-ai/status')
      .flush({ ...BASE_STATUS, jobId: 'job-err-1', state: 'CompletedWithErrors', errors: ['boom'] });

    expect(service.showBanner()).toBe(true);

    vi.advanceTimersByTime(10000);
    expect(service.showBanner()).toBe(true);

    service.dismissBanner();
    expect(service.showBanner()).toBe(false);

    // Same job stays hidden on reload
    service.reset();
    service.loadStatus();
    httpMock
      .expectOne('/api/translations/sync-ai/status')
      .flush({ ...BASE_STATUS, jobId: 'job-err-1', state: 'CompletedWithErrors', errors: ['boom'] });
    expect(service.showBanner()).toBe(false);

    // A new job with a different jobId shows again
    service.loadStatus();
    httpMock
      .expectOne('/api/translations/sync-ai/status')
      .flush({ ...BASE_STATUS, jobId: 'job-new-2', state: 'Completed', currentStage: null });
    expect(service.showBanner()).toBe(true);
  });
});
