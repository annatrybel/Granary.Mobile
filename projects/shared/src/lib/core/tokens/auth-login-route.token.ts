import { InjectionToken } from '@angular/core';

export const AUTH_LOGIN_ROUTE = new InjectionToken<string | null>('AUTH_LOGIN_ROUTE', {
  providedIn: 'root',
  factory: () => null,
});
