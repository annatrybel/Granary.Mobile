import { InjectionToken } from '@angular/core';

export interface AppConfig {
  readonly backendOrigin: string;
}

export const APP_CONFIG = new InjectionToken<AppConfig>('APP_CONFIG', {
  providedIn: 'root',
  factory: () => ({ backendOrigin: '' }),
});

export async function loadAppConfig(url = '/config.json'): Promise<AppConfig> {
  try {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) {
      return { backendOrigin: '' };
    }

    const loaded = (await response.json()) as Partial<AppConfig>;
    return { backendOrigin: (loaded.backendOrigin ?? '').trim().replace(/\/+$/, '') };
  } catch {
    return { backendOrigin: '' };
  }
}
