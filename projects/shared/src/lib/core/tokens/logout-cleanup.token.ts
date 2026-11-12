import { EnvironmentProviders, InjectionToken, makeEnvironmentProviders } from '@angular/core';

export type LogoutCleanupFn = () => unknown | Promise<unknown>;

export const LOGOUT_CLEANUP = new InjectionToken<LogoutCleanupFn>('LOGOUT_CLEANUP');

export function provideLogoutCleanup(cleanupFn: LogoutCleanupFn): EnvironmentProviders {
  return makeEnvironmentProviders([
    {
      provide: LOGOUT_CLEANUP,
      useValue: cleanupFn,
      multi: true,
    },
  ]);
}