import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { 
  API_BASE_URL, 
  PagedResult, 
  DietDto, 
  AdminRecipeItem, 
  AdminRecipeKpis, 
  AdminRecipeEdit, 
  AdminRecipeIngredient,
  AdminRecipeEditPayload 
} from '@granary/shared';

export type { 
  DietDto, 
  AdminRecipeItem, 
  AdminRecipeKpis, 
  AdminRecipeEdit, 
  AdminRecipeIngredient,
  AdminRecipeEditPayload 
};

export interface GetRecipesFilterParams {
  search?: string;
  dietId?: string | null;
  needsAttention?: boolean | null;
  pageNumber: number;
  pageSize: number;
}

@Injectable({ providedIn: 'root' })
export class AdminRecipesService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);
  private readonly url = `${this.apiBaseUrl}/admin/recipes`;

 getDiets = (lang = 'pl') => 
  this.http.get<DietDto[]>(`${this.apiBaseUrl}/recipes/diets`, { params: { lang } });

  getKpis = () => this.http.get<AdminRecipeKpis>(`${this.url}/kpis`);
  getRecipeForEdit = (id: string) => this.http.get<AdminRecipeEdit>(`${this.url}/${id}`);
  updateRecipe = (id: string, payload: AdminRecipeEditPayload) => this.http.put<AdminRecipeEdit>(`${this.url}/${id}`, payload);
  createRecipe = (payload: AdminRecipeEditPayload) => this.http.post<AdminRecipeEdit>(this.url, payload);
  deleteRecipe = (id: string) => this.http.delete<boolean>(`${this.url}/${id}`);

  getRecipes(params: GetRecipesFilterParams) {
    let p = new HttpParams()
      .set('pageNumber', params.pageNumber)
      .set('pageSize', params.pageSize);

    if (params.search) p = p.set('search', params.search);
    if (params.dietId) p = p.set('dietId', params.dietId);
    if (params.needsAttention != null) p = p.set('needsAttention', params.needsAttention);

    return this.http.get<PagedResult<AdminRecipeItem>>(this.url, { params: p });
  }
}