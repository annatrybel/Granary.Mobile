import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_BASE_URL, PagedResult } from '@granary/shared';

export interface AdminCategory {
  id: string;
  name: string;
  localizedName?: string;
  imageUrl: string | null;
  displayOrder: number;
  isPantryStaple: boolean;
  translations?: Record<string, string>;
}

export interface AdminCategoryUpdate {
  name: string;
  displayOrder: number;
  imageUrl: string | null;
  isPantryStaple: boolean;
  translations?: Record<string, string | null>;
}

@Injectable({ providedIn: 'root' })
export class AdminCategoriesService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);
  private readonly categoriesUrl = `${this.apiBaseUrl}/admin/categories`;

  getCategories(page = 1, pageSize = 10, search = ''): Observable<PagedResult<AdminCategory>> {
    let params = new HttpParams()
      .set('page', page.toString())
      .set('pageSize', pageSize.toString());

    if (search.trim()) {
      params = params.set('search', search.trim());
    }

    return this.http.get<PagedResult<AdminCategory>>(this.categoriesUrl, { params });
  }

  createCategory(value: AdminCategoryUpdate): Observable<AdminCategory> {
    return this.http.post<AdminCategory>(this.categoriesUrl, value);
  }

  createCategoryWithFile(value: AdminCategoryUpdate, imageFile: File): Observable<AdminCategory> {
    return this.http.post<AdminCategory>(this.categoriesUrl, this.buildFormData(value, imageFile));
  }

  updateCategory(id: string, value: AdminCategoryUpdate): Observable<AdminCategory> {
    return this.http.put<AdminCategory>(`${this.categoriesUrl}/${id}`, value);
  }

  updateCategoryWithFile(id: string, value: AdminCategoryUpdate, imageFile: File): Observable<AdminCategory> {
    return this.http.put<AdminCategory>(`${this.categoriesUrl}/${id}`, this.buildFormData(value, imageFile));
  }

  deleteCategory(id: string): Observable<boolean> {
    return this.http.delete<boolean>(`${this.categoriesUrl}/${id}`);
  }

  private buildFormData(value: AdminCategoryUpdate, imageFile: File): FormData {
    const formData = new FormData();
    formData.append('Name', value.name);
    formData.append('DisplayOrder', String(value.displayOrder));
    formData.append('ImageUrl', value.imageUrl ?? '');
    formData.append('IsPantryStaple', String(value.isPantryStaple));
    if (value.translations !== undefined) {
      formData.append('TranslationsJson', JSON.stringify(value.translations));
    }
    formData.append('ImageFile', imageFile);
    return formData;
  }
}