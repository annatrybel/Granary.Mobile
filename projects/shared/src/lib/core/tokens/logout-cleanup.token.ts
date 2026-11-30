import { InjectionToken } from '@angular/core';

export type LogoutCleanupFn = () => unknown | Promise<unknown>;

export const LOGOUT_CLEANUP = new InjectionToken<readonly LogoutCleanupFn[]>('LOGOUT_CLEANUP');