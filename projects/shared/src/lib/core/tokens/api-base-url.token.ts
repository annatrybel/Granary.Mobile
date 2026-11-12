import { inject, InjectionToken } from '@angular/core';
import { APP_CONFIG } from './app-config.token';

export const API_BASE_URL = new InjectionToken<string>('API_BASE_URL', {
  providedIn: 'root',
  factory: () => {
    const config = inject(APP_CONFIG, { optional: true });
    const origin = config?.backendOrigin?.trim().replace(/\/+$/, '') ?? '';
    return origin ? `${origin}/api` : '/api';
  },
});