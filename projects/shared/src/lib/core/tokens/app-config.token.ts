import { EnvironmentProviders, InjectionToken, inject, provideAppInitializer } from '@angular/core';

export interface AppConfig {
  backendOrigin: string;
}

export const APP_CONFIG = new InjectionToken<AppConfig>('APP_CONFIG', {
  providedIn: 'root',
  factory: () => ({ backendOrigin: '' }),
});

export async function loadAppConfig(config: AppConfig, url = '/config.json'): Promise<void> {
  try {
    const response = await fetch(url, { cache: 'no-store' });
    if (response.ok) {
      const loaded = (await response.json()) as Partial<AppConfig>;
      config.backendOrigin = (loaded.backendOrigin ?? '').trim().replace(/\/+$/, '');
    }
  } catch {
  }
}

export function provideAppConfig(url = '/config.json'): EnvironmentProviders {
  return provideAppInitializer(() => loadAppConfig(inject(APP_CONFIG), url));
}