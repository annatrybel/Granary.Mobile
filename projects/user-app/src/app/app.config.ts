import {
  ApplicationConfig,
  provideBrowserGlobalErrorListeners,
  provideAppInitializer,
  inject,
  isDevMode
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideServiceWorker } from '@angular/service-worker';
import { USER_ROUTES  } from './user.routes';
import { authInterceptor, provideAppConfig, LOGOUT_CLEANUP } from '@granary/shared';
import { AppDatabase } from './core/db/app-database';
import { SyncService } from './core/services/sync.service';
import { ThemeService } from '@granary/shared';
import { PwaInstallService } from './core/services/pwa-install.service';
import { ProfilePreferencesService } from './profile/services/profile-preferences.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideAppConfig(),
    // Czyści dane offline poprzedniego użytkownika (IndexedDB oraz cache danych Service Workera) przy wylogowaniu.
    {
      provide: LOGOUT_CLEANUP,
      multi: true,
      useFactory: () => {
        const db = inject(AppDatabase);
        return async () => {
          await db.delete();
          await db.open();

          if (typeof caches !== 'undefined') {
            try {
              const keys = await caches.keys();
              await Promise.all(
                keys
                  .filter(key => key.startsWith('ngsw:') && key.includes(':data:'))
                  .map(key => caches.delete(key))
              );
            } catch {
            }
          }
        };
      }
    },
    provideRouter(USER_ROUTES),
    provideHttpClient(
      withInterceptors([authInterceptor])
    ),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
    provideAppInitializer(() => {
      inject(ThemeService);
      inject(ProfilePreferencesService);
      inject(SyncService);
      inject(PwaInstallService);
    }),
  ],
};
