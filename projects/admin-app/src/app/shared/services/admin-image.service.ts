import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { API_BASE_URL } from '@granary/shared';

export type AdminImageKind = 'product' | 'recipe';

@Injectable({ providedIn: 'root' })
export class AdminImageService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);

  generate(kind: AdminImageKind, name: string): Observable<string> {
    if (kind === 'product') {
      return this.http.post<any>(`${this.apiBaseUrl}/pantry/items/generate-product-image`, { name }).pipe(
        map(res => {
          const url = res?.imageUrl || (typeof res === 'string' ? res : null);
          if (!url) throw new Error(res?.message || 'Nie udało się wygenerować zdjęcia produktu.');
          return url;
        })
      );
    }

    return this.http.post<any>(`${this.apiBaseUrl}/recipes/generate-image`, { title: name }).pipe(
      map(res => {
        // Obsługujemy zarówno { imageUrl: "..." } jak i zwykły string
        const url = res?.imageUrl || (typeof res === 'string' ? res : null);
        if (!url) {
          throw new Error(res?.message || 'Nie udało się wygenerować obrazu.');
        }
        return url;
      })
    );
  }
}