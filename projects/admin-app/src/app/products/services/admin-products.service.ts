import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_BASE_URL, PagedResult } from '@granary/shared';

export interface CatalogProductDto {
  id: string;
  name: string;
  localizedName?: string;
  defaultUnit?: string;
  categoryId?: string;
  categoryName?: string;
  localizedCategoryName?: string;
  defaultShelfLifeDays?: number;
  imageUrl?: string;
  createdByUserId?: string | null;
  translations?: Record<string, string>;
}

export interface CatalogProductsPage extends PagedResult<CatalogProductDto> {
  customProductsCount: number;
}

export interface CategoryDto {
  id: string;
  name: string;
  imageUrl?: string | null;
  displayOrder?: number;
  isPantryStaple?: boolean;
}

export interface ProductFormValue {
  name: string;
  imageUrl: string | null;
  defaultUnit: string | null;
  defaultShelfLifeDays: number;
  categoryId: string;
  translations?: Record<string, string | null>;
}

export type ProductOriginFilter = 'all' | 'system' | 'custom';

@Injectable({
  providedIn: 'root'
})
export class AdminProductsService {
  private readonly http = inject(HttpClient);
  private readonly apiBaseUrl = inject(API_BASE_URL);
  
  private readonly adminCatalogUrl = `${this.apiBaseUrl}/admin/catalog-products`;
  private readonly categoriesUrl = `${this.apiBaseUrl}/catalog-products/categories`;

  getProducts(
    page: number, 
    pageSize: number, 
    search = '', 
    categoryId?: string,
    productType: ProductOriginFilter = 'all'
  ): Observable<CatalogProductsPage> {
    let params = new HttpParams()
      .set('page', page.toString())
      .set('pageSize', pageSize.toString());

    if (search && search.trim()) {
      params = params.set('search', search.trim());
    }

    if (categoryId && categoryId !== 'all') {
      params = params.set('categoryId', categoryId);
    }

    if (productType === 'custom') {
      params = params.set('isCustom', 'true');
    } else if (productType === 'system') {
      params = params.set('isCustom', 'false');
    }

    return this.http.get<CatalogProductsPage>(this.adminCatalogUrl, { params });
  }

  getCategories(): Observable<CategoryDto[]> {
    return this.http.get<CategoryDto[]>(this.categoriesUrl);
  }

  createProduct(value: ProductFormValue): Observable<CatalogProductDto> {
    return this.http.post<CatalogProductDto>(this.adminCatalogUrl, value);
  }

  updateProduct(id: string, value: ProductFormValue): Observable<CatalogProductDto> {
    return this.http.put<CatalogProductDto>(`${this.adminCatalogUrl}/${id}`, value);
  }

  promoteProduct(id: string, value: ProductFormValue): Observable<CatalogProductDto> {
    return this.http.post<CatalogProductDto>(`${this.adminCatalogUrl}/${id}/promote`, value);
  }

  deleteProduct(id: string): Observable<boolean> {
    return this.http.delete<boolean>(`${this.adminCatalogUrl}/${id}`);
  }
}