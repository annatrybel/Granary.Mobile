import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Observable, defer, firstValueFrom } from 'rxjs';
import { map } from 'rxjs/operators';
import { API_BASE_URL, CatalogProductDto, DietDto } from '@granary/shared';
import { AppDatabase } from '../../core/db/app-database';
import { NetworkService } from '../../core/services/network.service';
import { SyncService } from '../../core/services/sync.service';
import { RecipeStorageService } from './recipe-storage.service';

import {
  RecipeMatchDto,
  RecipeDetailDto,
  VoteRecipeRequest,
  VoteResultDto,
  CreateCustomRecipePayload,
  RecipeQueryParams,
  PagedRecipesResult
} from '@granary/shared';

export interface DeductedIngredientDto {
  productId: string;
  productName: string;
  quantity: number;
  unit: string;
}

const unwrap = (res: any): any => res?.data ?? res?.result ?? res;

@Injectable({
  providedIn: 'root'
})
export class RecipeService {
  private readonly http = inject(HttpClient);
  private readonly db = inject(AppDatabase);
  private readonly storage = inject(RecipeStorageService);
  private readonly network = inject(NetworkService);
  private readonly sync = inject(SyncService);
  private readonly apiBaseUrl = inject(API_BASE_URL);
  private readonly baseUrl = `${this.apiBaseUrl}/recipes`;
  private readonly catalogUrl = `${this.apiBaseUrl}/catalog-products`;

  getDiets(lang = 'pl'): Observable<DietDto[]> {
    return this.http.get<any>(`${this.baseUrl}/diets`, { params: { lang } }).pipe(
      map((res: any) => {
        const raw = unwrap(res);
        return Array.isArray(raw) ? (raw as DietDto[]) : [];
      })
    );
  }

  getRecipes(filters: RecipeQueryParams): Observable<PagedRecipesResult> {
    return new Observable<PagedRecipesResult>(subscriber => {
      let cancelled = false;

      void (async () => {
        try {
          let emittedCached = false;
          if (this.canShowCachedFirst(filters)) {
            const cached = await this.storage.getLocalRecipes(filters);
            if (cancelled) return;
            if (cached.items.length > 0) {
              subscriber.next(cached);
              emittedCached = true;
            }
          }

          if (this.network.isOnline()) {
            if (await this.db.pendingCount() > 0) await this.sync.flush();
            try {
              const result = await firstValueFrom(this.fetchRecipes(filters));
              if ((await this.db.pendingCount('recipe')) === 0) {
                await this.storage.cacheRecipes(result.items);
              }
              if (cancelled) return;
              subscriber.next(result);
              subscriber.complete();
              return;
            } catch (error) {
              if (!this.isNetworkError(error)) {
                if (emittedCached) subscriber.complete();
                else subscriber.error(error);
                return;
              }
            }
          }

          if (cancelled) return;
          if (!emittedCached) subscriber.next(await this.storage.getLocalRecipes(filters));
          subscriber.complete();
        } catch (error) {
          subscriber.error(error);
        }
      })();

      return () => { cancelled = true; };
    });
  }

  getSuggestedRecipes(expiringCatalogIds: string[], limit = 3, dietId?: string | null): Observable<RecipeMatchDto[]> {
    return new Observable<RecipeMatchDto[]>(subscriber => {
      let cancelled = false;

      void (async () => {
        try {
          const cached = await this.storage.getSuggestedRecipes(limit);
          if (cancelled) return;
          if (this.network.isOnline() && cached.length > 0) subscriber.next(cached);

          if (this.network.isOnline()) {
            try {
              const suggestions = await this.fetchSuggestions(expiringCatalogIds, limit, dietId);
              await this.storage.cacheSuggestions(suggestions);
              if (cancelled) return;
              subscriber.next(suggestions);
              subscriber.complete();
              return;
            } catch (error) {
              if (!this.isNetworkError(error)) throw error;
            }
          }

          if (cancelled) return;
          subscriber.next(cached);
          subscriber.complete();
        } catch (error) {
          subscriber.error(error);
        }
      })();

      return () => { cancelled = true; };
    });
  }

  getById(id: string): Observable<RecipeDetailDto> {
    return new Observable<RecipeDetailDto>(subscriber => {
      let cancelled = false;

      void (async () => {
        try {
          const recipeId = await this.db.resolveId(id);
          const local = await this.storage.getLocalDetail(recipeId);
          if (cancelled) return;
          if (local) subscriber.next(local);

          if (this.network.isOnline()) {
            try {
              const raw = await firstValueFrom(this.http.get<any>(`${this.baseUrl}/${recipeId}`));
              const detail = this.storage.mapDetail(unwrap(raw), recipeId);
              await this.storage.cacheDetail(detail);
              if (cancelled) return;
              subscriber.next(detail);
              subscriber.complete();
              return;
            } catch (error) {
              if (!this.isNetworkError(error)) throw error;
            }
          }

          if (cancelled) return;
          if (!local) throw new Error(`Przepis ${id} nie jest dostępny offline`);
          subscriber.complete();
        } catch (error) {
          subscriber.error(error);
        }
      })();

      return () => { cancelled = true; };
    });
  }

  cookRecipe(recipeId: string, lang = 'pl'): Observable<DeductedIngredientDto[]> {
    return defer(async () => {
      const id = await this.db.resolveId(recipeId);
      const params = new HttpParams().set('lang', lang);

      if (this.network.isOnline()) {
        const res = await firstValueFrom(this.http.post<any>(`${this.baseUrl}/${id}/cook`, {}, { params }));
        const data = unwrap(res);
        return Array.isArray(data) ? (data as DeductedIngredientDto[]) : [];
      }

      throw new Error('Odliczenie ze spiżarni wymaga połączenia z internetem.');
    });
  }

  searchCatalogProducts(query?: string, categoryId?: string): Observable<CatalogProductDto[]> {
    let params = new HttpParams();
    if (query?.trim()) params = params.set('query', query.trim());
    if (categoryId) params = params.set('categoryId', categoryId);

    return this.http.get<any>(this.catalogUrl, { params }).pipe(
      map((res: any): CatalogProductDto[] => {
        const raw = unwrap(res);
        return Array.isArray(raw) ? (raw as CatalogProductDto[]) : [];
      })
    );
  }

  createCatalogProduct(name: string): Observable<CatalogProductDto> {
    return this.http.post<any>(`${this.apiBaseUrl}/catalog-products/custom`, { name: name.trim() }).pipe(
      map((res: any): CatalogProductDto => unwrap(res))
    );
  }

  toggleFavorite(recipeId: string): Observable<boolean> {
    return defer(async () => {
      const id = await this.db.resolveId(recipeId);
      if (this.network.isOnline()) {
        try {
          const res = await firstValueFrom(this.http.post<any>(`${this.baseUrl}/${id}/favorite`, {}));
          const isFavorite = !!(unwrap(res) ?? true);
          await this.storage.setLocalFavorite(id, isFavorite);
          return isFavorite;
        } catch (error) {
          if (!this.isNetworkError(error)) throw error;
        }
      }

      const current = (await this.db.recipes.get(id))?.isFavorite ?? (await this.db.recipeDetails.get(id))?.isFavorite ?? false;
      await this.storage.setLocalFavorite(id, !current);
      await this.db.enqueue({ action: 'TOGGLE_FAVORITE', entity: 'recipe', entityId: id, payload: {} });
      return !current;
    });
  }

  voteRecipe(recipeId: string, isLike: boolean): Observable<VoteResultDto> {
    return defer(async () => {
      const id = await this.db.resolveId(recipeId);
      const payload: VoteRecipeRequest = { isLike };

      if (this.network.isOnline()) {
        try {
          const res = await firstValueFrom(this.http.post<any>(`${this.baseUrl}/${id}/vote`, payload));
          const result: VoteResultDto = unwrap(res);
          await this.storage.applyVoteResult(id, result);
          return result;
        } catch (error) {
          if (!this.isNetworkError(error)) throw error;
        }
      }

      const result = await this.storage.calculateLocalVote(id, isLike);
      await this.storage.applyVoteResult(id, result);
      await this.db.enqueue({ action: 'VOTE', entity: 'recipe', entityId: id, payload });
      return result;
    });
  }

  createRecipe(payload: CreateCustomRecipePayload): Observable<RecipeDetailDto> {
    return defer(async () => {
      if (this.network.isOnline()) {
        try {
          const res = await firstValueFrom(this.http.post<any>(this.baseUrl, payload));
          const created: RecipeDetailDto = unwrap(res);
          await this.storage.cacheDetail(created);
          return created;
        } catch (error) {
          if (!this.isNetworkError(error)) throw error;
        }
      }

      const detail = this.storage.buildLocalDetail(this.db.newId(), payload);
      await this.storage.cacheDetail(detail, false);
      await this.db.enqueue({ action: 'CREATE', entity: 'recipe', entityId: detail.id, payload });
      return detail;
    });
  }

  updateRecipe(recipeId: string, payload: CreateCustomRecipePayload): Observable<RecipeDetailDto> {
    return defer(async () => {
      const id = await this.db.resolveId(recipeId);

      if (this.network.isOnline()) {
        try {
          const res = await firstValueFrom(this.http.put<any>(`${this.baseUrl}/${id}`, payload));
          const updated: RecipeDetailDto = unwrap(res);
          await this.storage.cacheDetail(updated);
          return updated;
        } catch (error) {
          if (!this.isNetworkError(error)) throw error;
        }
      }

      const previous = await this.db.recipeDetails.get(id);
      const detail = {
        ...this.storage.buildLocalDetail(id, payload),
        isFavorite: previous?.isFavorite ?? false,
        likesCount: previous?.likesCount ?? 0,
        dislikesCount: previous?.dislikesCount ?? 0,
        userVote: previous?.userVote ?? null
      };
      await this.storage.cacheDetail(detail, false);
      await this.db.enqueue({ action: 'UPDATE', entity: 'recipe', entityId: id, payload });
      return detail;
    });
  }

  deleteRecipe(recipeId: string): Observable<boolean> {
    return defer(async () => {
      const id = await this.db.resolveId(recipeId);
      if (this.network.isOnline()) {
        try {
          await firstValueFrom(this.http.delete<any>(`${this.baseUrl}/${id}`));
          await this.storage.removeLocalRecipe(id);
          return true;
        } catch (error) {
          if (!this.isNetworkError(error)) throw error;
        }
      }

      await this.storage.removeLocalRecipe(id);
      await this.db.enqueue({ action: 'DELETE', entity: 'recipe', entityId: id, payload: { id } });
      return true;
    });
  }

  generateRecipeImage(title: string): Observable<{ imageUrl: string }> {
    return this.http.post<{ imageUrl: string }>(
      `${this.apiBaseUrl}/recipes/generate-image`,
      { title }
    );
  }

  private fetchRecipes(filters: RecipeQueryParams): Observable<PagedRecipesResult> {
    let params = new HttpParams()
      .set('scope', filters.scope)
      .set('page', filters.page.toString())
      .set('pageSize', filters.pageSize.toString())
      .set('sortBy', filters.sortBy || 'match');

    const optionalFilters: Record<string, string | number | undefined | null> = {
      query: filters.query?.trim(),
      items: filters.items?.trim(),
      maxTime: filters.maxTime
    };

    Object.entries(optionalFilters).forEach(([key, val]) => {
      if (val !== undefined && val !== null && val !== '') params = params.set(key, val.toString());
    });

    if (filters.dietId) {
      params = params.set('dietId', filters.dietId);
    }

    return this.http.get<any>(this.baseUrl, { params }).pipe(
      map((res: any): PagedRecipesResult => {
        const raw = unwrap(res);
        return {
          items: (raw?.items ?? []) as RecipeMatchDto[],
          totalCount: raw?.totalCount ?? 0,
          page: raw?.page ?? filters.page,
          pageSize: raw?.pageSize ?? filters.pageSize,
          hasMore: raw?.hasMore ?? ((raw?.page ?? filters.page) * (raw?.pageSize ?? filters.pageSize) < (raw?.totalCount ?? 0))
        };
      })
    );
  }

  private async fetchSuggestions(expiringCatalogIds: string[], limit: number, dietId?: string | null): Promise<RecipeMatchDto[]> {
    const pageSize = 30;
    const byId = new Map<string, RecipeMatchDto>();

    if (expiringCatalogIds.length > 0) {
      const [fromExpiring, general] = await Promise.all([
        firstValueFrom(this.fetchRecipes({ scope: 'all', sortBy: 'match', page: 1, pageSize, dietId, items: expiringCatalogIds.join(',') })),
        firstValueFrom(this.fetchRecipes({ scope: 'all', sortBy: 'match', page: 1, pageSize, dietId }))
      ]);
      fromExpiring.items.forEach(r => byId.set(r.recipeId, r));
      general.items.forEach(r => { if (!byId.has(r.recipeId)) byId.set(r.recipeId, r); });
    } else {
      const general = await firstValueFrom(this.fetchRecipes({ scope: 'all', sortBy: 'match', page: 1, pageSize, dietId }));
      general.items.forEach(r => byId.set(r.recipeId, r));
    }

    return this.storage.rankForSuggestions([...byId.values()]).slice(0, limit);
  }

  private canShowCachedFirst(filters: RecipeQueryParams): boolean {
    return filters.page === 1
      && !filters.query?.trim()
      && !filters.items?.trim()
      && !filters.dietId
      && !filters.maxTime
      && (filters.sortBy ?? 'match') === 'match';
  }

  private isNetworkError(error: unknown): boolean {
    return error instanceof HttpErrorResponse && error.status === 0;
  }
}