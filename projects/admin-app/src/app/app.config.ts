import {
  ApplicationConfig,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { AUTH_LOGIN_ROUTE, authInterceptor } from '@granary/shared';
import { ADMIN_ROUTES } from './admin.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    { provide: AUTH_LOGIN_ROUTE, useValue: '/login' },
    provideRouter(ADMIN_ROUTES),
    provideHttpClient(withInterceptors([authInterceptor])),
  ],
};
