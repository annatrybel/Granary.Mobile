import { EnvironmentProviders, InjectionToken, inject, provideAppInitializer } from '@angular/core';

export interface AppConfig {
  backendOrigin: string;
}

export const APP_CONFIG = new InjectionToken<AppConfig>('APP_CONFIG', {
  providedIn: 'root',
  factory: () => ({ backendOrigin: '' }),
});

export function provideAppConfig(url = '/config.json'): EnvironmentProviders {
  return provideAppInitializer(async () => {
    const config = inject(APP_CONFIG);
    try {
      const response = await fetch(url, { cache: 'no-store' });
      if (response.ok) {
        const loaded = (await response.json()) as Partial<AppConfig>;
        config.backendOrigin = (loaded.backendOrigin ?? '').trim().replace(/\/+$/, '');
      }
    } catch {
    }
  });
}