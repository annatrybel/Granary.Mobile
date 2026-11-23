import { Injectable, inject, signal } from '@angular/core';
import { SwPush } from '@angular/service-worker';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { ProfileService } from '@granary/shared';

@Injectable({ providedIn: 'root' })
export class PushNotificationService {
  private readonly swPush = inject(SwPush);
  private readonly profileService = inject(ProfileService);

  readonly permission = signal<NotificationPermission | 'unsupported'>(
    typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
  );
  readonly isDeviceSubscribed = signal<boolean>(false);

  constructor() {
    if (this.swPush.isEnabled) {
      this.swPush.subscription.pipe(takeUntilDestroyed()).subscribe(sub => {
        this.isDeviceSubscribed.set(sub !== null);
        this.refreshPermission();
      });
    }
  }

  get isSupported(): boolean {
    return this.swPush.isEnabled && typeof Notification !== 'undefined';
  }

  refreshPermission(): void {
    this.permission.set(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);
  }

  async subscribe(): Promise<boolean> {
    this.refreshPermission();
    if (!this.isSupported) return false;

    try {
      const { publicKey } = await firstValueFrom(this.profileService.getPushPublicKey());
      const sub = await this.swPush.requestSubscription({ serverPublicKey: publicKey });
      this.refreshPermission();
      const saved = await this.sendToServer(sub);
      this.isDeviceSubscribed.set(saved);
      return saved;
    } catch (err) {
      this.refreshPermission();
      console.error('Nie udało się włączyć powiadomień push:', err);
      return false;
    }
  }

  async syncIfGranted(): Promise<boolean> {
    this.refreshPermission();
    if (!this.isSupported || this.permission() !== 'granted') return false;
    return await this.subscribe();
  }

  private async sendToServer(sub: PushSubscription): Promise<boolean> {
    const json = sub.toJSON();
    if (!json.endpoint || !json.keys?.['p256dh'] || !json.keys?.['auth']) return false;

    await firstValueFrom(this.profileService.savePushSubscription({
      endpoint: json.endpoint,
      p256dh: json.keys['p256dh'],
      auth: json.keys['auth'],
    }));
    return true;
  }
}
