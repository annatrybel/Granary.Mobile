import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, defer, throwError } from 'rxjs';
import { API_BASE_URL } from '../tokens/api-base-url.token';
import { UserProfileDto, UpdateProfileResponseDto } from '../../models/profile.models';

export interface ContactMessageDto {
  name: string;
  email: string;
  subject?: string;
  message: string;
}

export interface NotificationDto {
  id: string;
  pantryItemId?: string;
  productName: string;
  daysRemaining: number;
  isRead: boolean;
  createdAtUtc: string;
}

export interface SavePushSubscriptionDto {
  endpoint: string;
  p256dh: string;
  auth: string;
}

@Injectable({
  providedIn: 'root'
})
export class ProfileService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);
  private readonly baseUrl = `${this.apiBaseUrl}/profile`;

  readonly notifications = signal<NotificationDto[]>([]);

  readonly unreadCount = computed(() =>
    this.notifications().filter(n => !n.isRead).length
  );

  clearNotifications(): void {
    this.notifications.set([]);
  }

  loadNotifications(onlyUnread: boolean = true): void {
    this.getNotifications(onlyUnread).subscribe({
      next: (items) => this.notifications.set(items ?? []),
      error: (err) => console.error('Błąd pobierania powiadomień:', err)
    });
  }

  getNotifications(onlyUnread: boolean = true): Observable<NotificationDto[]> {
    return this.http.get<NotificationDto[]>(`${this.baseUrl}/notifications?onlyUnread=${onlyUnread}`);
  }

  markNotificationAsRead(id: string): Observable<boolean> {
    return defer(() => {
      const previous = this.notifications();
      this.notifications.update(list => list.filter(n => n.id !== id));

      return this.http.patch<boolean>(`${this.baseUrl}/notifications/${id}/read`, {}).pipe(
        catchError(err => {
          this.notifications.set(previous);
          return throwError(() => err);
        })
      );
    });
  }

  savePushSubscription(dto: SavePushSubscriptionDto): Observable<boolean> {
    return this.http.post<boolean>(`${this.baseUrl}/push-subscription`, dto);
  }

  getPushPublicKey(): Observable<{ publicKey: string }> {
    return this.http.get<{ publicKey: string }>(`${this.baseUrl}/push-public-key`);
  }
  updateExpiryNotifications(enabled: boolean): Observable<boolean> {
    return this.http.patch<boolean>(`${this.baseUrl}/notifications-settings`, {
      expiryNotifications: enabled
    });
  }

  getProfile(): Observable<UserProfileDto> {
    return this.http.get<UserProfileDto>(`${this.baseUrl}/me`);
  }

  updateProfile(formData: FormData): Observable<UpdateProfileResponseDto> {
    return this.http.put<UpdateProfileResponseDto>(`${this.baseUrl}/update-profile`, formData);
  }

  updateDarkMode(darkMode: boolean): Observable<void> {
    return this.http.patch<void>(`${this.baseUrl}/dark-mode`, { darkMode });
  }

  updateLanguage(language: string): Observable<void> {
    return this.http.patch<void>(`${this.baseUrl}/language`, { language });
  }

  updateDietaryPreference(dietId: string | null): Observable<boolean> {
    return this.http.patch<boolean>(`${this.baseUrl}/dietary-preference`, { dietId });
  }

  sendContactMessage(dto: ContactMessageDto): Observable<void> {
    return this.http.post<void>(`${this.baseUrl}/contact`, dto);
  }

  requestEmailChange(newEmail: string, currentPassword: string): Observable<boolean> {
    return this.http.post<boolean>(`${this.baseUrl}/request-email-change`, {
      newEmail,
      currentPassword
    });
  }

  confirmEmailChange(userId: string, newEmail: string, token: string): Observable<boolean> {
    return this.http.post<boolean>(`${this.baseUrl}/confirm-email-change`, {
      userId,
      newEmail,
      token
    });
  }
}

