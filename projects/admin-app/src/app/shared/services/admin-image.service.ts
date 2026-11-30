import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { API_BASE_URL } from '@granary/shared';

export type AdminImageKind = 'product' | 'recipe';

type ImageGenerateResponse = string | { imageUrl?: string; message?: string };

@Injectable({ providedIn: 'root' })
export class AdminImageService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);

  generate(kind: AdminImageKind, name: string): Observable<string> {
    const endpoint =
      kind === 'product'
        ? `${this.apiBaseUrl}/pantry/items/generate-product-image`
        : `${this.apiBaseUrl}/recipes/generate-image`;
    const body = kind === 'product' ? { name } : { title: name };
    const fallbackError =
      kind === 'product'
        ? 'Nie udało się wygenerować zdjęcia produktu.'
        : 'Nie udało się wygenerować obrazu.';

    return this.http.post<ImageGenerateResponse>(endpoint, body).pipe(
      map(res => {
        const url = typeof res === 'string' ? res : res?.imageUrl;
        if (!url) {
          throw new Error((typeof res === 'object' && res?.message) || fallbackError);
        }
        return url;
      })
    );
  }
}
