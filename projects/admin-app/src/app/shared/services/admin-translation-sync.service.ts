import { Injectable, DestroyRef, computed, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { EMPTY, Subscription, timer } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { API_BASE_URL, TranslationService, extractApiError } from '@granary/shared';

export type AiTranslationSyncState =
  | 'Idle'
  | 'Queued'
  | 'Running'
  | 'Completed'
  | 'CompletedWithErrors'
  | 'Failed';

export interface AiTranslationSyncStatus {
  readonly jobId: string | null;
  readonly state: AiTranslationSyncState;
  readonly currentStage: string | null;
  readonly productsCount: number;
  readonly categoriesCount: number;
  readonly dietsCount: number;
  readonly recipesCount: number;
  readonly totalCount: number;
  readonly message: string | null;
  readonly errors: readonly string[];
  readonly startedAtUtc: string | null;
  readonly completedAtUtc: string | null;
}

const POLL_INTERVAL_MS = 2000;
const MAX_CONSECUTIVE_POLL_ERRORS = 3;
const AUTO_HIDE_COMPLETED_MS = 6000;
const DISMISSED_JOB_STORAGE_KEY = 'granary_admin_ai_sync_dismissed_job';

function getJobDismissKey(status: AiTranslationSyncStatus | null): string | null {
  return status?.jobId ?? status?.completedAtUtc ?? null;
}

function readDismissedJobKey(): string | null {
  try {
    return typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function'
      ? localStorage.getItem(DISMISSED_JOB_STORAGE_KEY)
      : null;
  } catch {
    return null;
  }
}

function writeDismissedJobKey(key: string): void {
  try {
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem(DISMISSED_JOB_STORAGE_KEY, key);
    }
  } catch {
  }
}

@Injectable({ providedIn: 'root' })
export class AdminTranslationSyncService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);
  private readonly translationService = inject(TranslationService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly syncUrl = `${this.apiBaseUrl}/translations/sync-ai`;
  private readonly statusUrl = `${this.apiBaseUrl}/translations/sync-ai/status`;
  private pollSub: Subscription | null = null;
  private autoHideTimer: ReturnType<typeof setTimeout> | null = null;
  private consecutivePollErrors = 0;

  readonly status = signal<AiTranslationSyncStatus | null>(null);
  readonly isTriggering = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);
  readonly bannerDismissed = signal<boolean>(false);

  readonly isRunning = computed<boolean>(() => {
    const state = this.status()?.state;
    return state === 'Queued' || state === 'Running';
  });

  readonly showBanner = computed<boolean>(() => {
    if (this.bannerDismissed()) return false;
    if (this.errorMessage()) return true;
    const state = this.status()?.state;
    return state !== undefined && state !== 'Idle';
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.stopPolling();
      this.clearAutoHideTimer();
    });
  }

  loadStatus(): void {
    this.http.get<AiTranslationSyncStatus>(this.statusUrl).subscribe({
      next: (status) => {
        this.status.set(status);
        if (status.state === 'Queued' || status.state === 'Running') {
          this.clearAutoHideTimer();
          this.bannerDismissed.set(false);
          this.startPolling();
          return;
        }

        const dismissKey = getJobDismissKey(status);
        if (status.state !== 'Idle' && dismissKey && dismissKey === readDismissedJobKey()) {
          this.clearAutoHideTimer();
          this.bannerDismissed.set(true);
          return;
        }

        if (status.state === 'Completed') {
          this.bannerDismissed.set(false);
          this.scheduleAutoHideForCompleted(status);
        }
      },
      error: () => {
        // Non-blocking background status check
      },
    });
  }

  triggerSync(): void {
    if (this.isTriggering() || this.isRunning()) return;

    this.clearAutoHideTimer();
    this.isTriggering.set(true);
    this.errorMessage.set(null);
    this.bannerDismissed.set(false);

    this.http.post<AiTranslationSyncStatus>(this.syncUrl, {}).subscribe({
      next: (status) => {
        this.isTriggering.set(false);
        this.status.set(status);
        if (status.state === 'Queued' || status.state === 'Running') {
          this.startPolling();
        } else if (status.state === 'Completed') {
          this.scheduleAutoHideForCompleted(status);
        }
      },
      error: (err: unknown) => {
        this.isTriggering.set(false);
        this.errorMessage.set(
          extractApiError(err, this.translationService.translate('admin.aiSync.triggerError'))
        );
      },
    });
  }

  dismissBanner(): void {
    this.clearAutoHideTimer();
    const dismissKey = getJobDismissKey(this.status());
    if (dismissKey) {
      writeDismissedJobKey(dismissKey);
    }
    this.bannerDismissed.set(true);
    this.errorMessage.set(null);
  }

  reset(): void {
    this.stopPolling();
    this.clearAutoHideTimer();
    this.consecutivePollErrors = 0;
    this.status.set(null);
    this.isTriggering.set(false);
    this.errorMessage.set(null);
    this.bannerDismissed.set(false);
  }

  private startPolling(): void {
    if (this.pollSub) return;
    this.consecutivePollErrors = 0;

    this.pollSub = timer(POLL_INTERVAL_MS, POLL_INTERVAL_MS)
      .pipe(
        switchMap(() =>
          this.http.get<AiTranslationSyncStatus>(this.statusUrl).pipe(
            catchError((err: unknown) => {
              if (err instanceof HttpErrorResponse && (err.status === 401 || err.status === 403)) {
                this.reset();
                return EMPTY;
              }

              this.consecutivePollErrors += 1;
              if (this.consecutivePollErrors >= MAX_CONSECUTIVE_POLL_ERRORS) {
                this.stopPolling();
                this.status.set(null);
                this.bannerDismissed.set(false);
                this.errorMessage.set(
                  extractApiError(err, this.translationService.translate('admin.aiSync.pollError'))
                );
              }
              return EMPTY;
            })
          )
        )
      )
      .subscribe({
        next: (status) => {
          this.consecutivePollErrors = 0;
          this.status.set(status);
          if (status.state !== 'Queued' && status.state !== 'Running') {
            this.stopPolling();
            if (status.state === 'Completed') {
              this.scheduleAutoHideForCompleted(status);
            }
          }
        },
      });
  }

  private scheduleAutoHideForCompleted(status: AiTranslationSyncStatus): void {
    this.clearAutoHideTimer();
    if (status.state !== 'Completed') return;

    this.autoHideTimer = setTimeout(() => {
      this.autoHideTimer = null;
      if (this.status()?.state === 'Completed') {
        this.dismissBanner();
      }
    }, AUTO_HIDE_COMPLETED_MS);
  }

  private clearAutoHideTimer(): void {
    if (this.autoHideTimer !== null) {
      clearTimeout(this.autoHideTimer);
      this.autoHideTimer = null;
    }
  }

  private stopPolling(): void {
    this.pollSub?.unsubscribe();
    this.pollSub = null;
  }
}
