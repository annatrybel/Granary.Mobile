import {
  ApplicationConfig,
  EnvironmentInjector,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import {
  AUTH_LOGIN_ROUTE,
  LOGOUT_CLEANUP,
  TranslationService,
  authInterceptor,
  provideTranslations,
} from '@granary/shared';
import { ADMIN_ROUTES } from './admin.routes';
import { AdminTranslationSyncService } from './shared/services/admin-translation-sync.service';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: AUTH_LOGIN_ROUTE, useValue: '/login' },
    provideTranslations({
      pl: () => import('./i18n/pl.json'),
      en: () => import('./i18n/en.json'),
    }),
    {
      provide: LOGOUT_CLEANUP,
      multi: true,
      useFactory: () => {
        const injector = inject(EnvironmentInjector);
        return () => injector.get(AdminTranslationSyncService).reset();
      },
    },
    provideRouter(ADMIN_ROUTES),
    provideHttpClient(withInterceptors([authInterceptor])),
    provideAppInitializer(() => inject(TranslationService).init()),
  ],
};
