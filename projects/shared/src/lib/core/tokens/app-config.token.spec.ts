import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadAppConfig } from './app-config.token';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('loadAppConfig', () => {
  it('returns a normalized config when the request succeeds', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ backendOrigin: ' https://api.example.com/// ' }),
      }),
    );

    await expect(loadAppConfig()).resolves.toEqual({
      backendOrigin: 'https://api.example.com',
    });
  });

  it('returns an empty config when the response is not successful', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));

    await expect(loadAppConfig()).resolves.toEqual({ backendOrigin: '' });
  });

  it('returns an empty config when the request fails', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network error')));

    await expect(loadAppConfig()).resolves.toEqual({ backendOrigin: '' });
  });
});
