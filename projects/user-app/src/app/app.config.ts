import {
  ApplicationConfig,
  EnvironmentInjector,
  provideBrowserGlobalErrorListeners,
  provideAppInitializer,
  inject,
  isDevMode
} from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideServiceWorker } from '@angular/service-worker';
import { USER_ROUTES } from './user.routes';
import {
  APP_CONFIG,
  AUTH_LOGIN_ROUTE,
  LANGUAGE_CHANGE_CLEANUP,
  LOGOUT_CLEANUP,
  ProfileService,
  ThemeService,
  TranslationService,
  authInterceptor,
  loadAppConfig,
  provideTranslations,
} from '@granary/shared';
import { AppDatabase } from './core/db/app-database';
import { SyncService } from './core/services/sync.service';
import { PwaInstallService } from './core/services/pwa-install.service';
import { ProfilePreferencesService } from './profile/services/profile-preferences.service';
import { PantryService } from './inventory/services/pantry.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: AUTH_LOGIN_ROUTE, useValue: '/auth' },
    provideTranslations({
      pl: () => import('./i18n/pl.json'),
      en: () => import('./i18n/en.json'),
    }),
    // Czyści zależne od języka tabele IndexedDB po zmianie języka.
    {
      provide: LANGUAGE_CHANGE_CLEANUP,
      multi: true,
      useFactory: () => {
        const db = inject(AppDatabase);
        return () => db.clearLocalizedCache();
      }
    },
    // Czyści dane offline oraz stan w pamięci poprzedniego użytkownika przy wylogowaniu.
    {
      provide: LOGOUT_CLEANUP,
      multi: true,
      useFactory: () => {
        const db = inject(AppDatabase);
        const injector = inject(EnvironmentInjector);
        return async () => {
          injector.get(ProfileService).clearNotifications();
          injector.get(PantryService).reset();
          injector.get(SyncService).reset();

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
    provideAppInitializer(async () => {
      const injector = inject(EnvironmentInjector);
      const config = inject(APP_CONFIG);
      await Promise.all([
        loadAppConfig(config),
        injector.get(TranslationService).init(),
      ]);

      injector.get(ThemeService);
      injector.get(ProfilePreferencesService);
      injector.get(SyncService);
      injector.get(PwaInstallService);
    }),
  ],
};
