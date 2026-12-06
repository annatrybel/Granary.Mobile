import type { PagedResult } from './common.models';

export interface MissingIngredientDto {
  productId: string;
  productName: string;
  quantity: number;
  unit: string;
}

export interface RecipeIngredientDto {
  productId: string;
  productName: string;
  quantity: number;
  unit: string;
  isOptional: boolean;
  isOwnedInPantry: boolean;
}

export interface DietDto {
  id: string;
  code: string;
  name: string;
}

export interface RecipeMatchDto {
  recipeId: string;
  title: string;
  imageUrl?: string;
  prepTimeMinutes: number;
  servings: number;
  calories?: number | null;
  diets?: DietDto[];
  matchPercentage: number;
  ownedIngredientsCount: number;
  totalIngredientsCount: number;
  expiringIngredientsSaved: number;
  canBeCookedNow: boolean;
  isFavorite: boolean;
  isCustom: boolean;
  usedIngredientsSummary?: string;
  missingIngredients: MissingIngredientDto[];
}

export interface RecipeDetailDto {
  id: string;
  title: string;
  instructions: string;
  imageUrl?: string;
  prepTimeMinutes: number;
  servings: number;
  calories?: number | null;
  diets?: DietDto[];
  isFavorite: boolean;
  isCustom?: boolean;
  likesCount: number;
  dislikesCount: number;
  userVote?: boolean | null;
  ingredients: RecipeIngredientDto[];
}

export interface VoteRecipeRequest {
  isLike: boolean;
}

export interface VoteResultDto {
  likesCount: number;
  dislikesCount: number;
  userVote: boolean | null;
}

export type RecipeTabScope = 'all' | 'favorites' | 'custom';

export interface RecipeFilters {
  maxTime: number | null;
  sortBy: 'match' | 'time' | 'calories' | 'rating';
  dietId: string | null;
}

export interface RecipeQueryParams {
  scope: RecipeTabScope;
  page: number;
  pageSize: number;
  query?: string;
  items?: string;
  maxTime?: number | null;
  sortBy?: 'match' | 'time' | 'calories' | 'rating';
  dietId?: string | null;
}

export type PagedRecipesResult = PagedResult<RecipeMatchDto>;

export interface CreateRecipeIngredientPayload {
  productId?: string;
  name: string;
  quantity: string;
}

export interface CreateCustomRecipePayload {
  title: string;
  dietIds?: string[];
  servings: number;
  calories?: number | null;
  prepTimeMinutes: number;
  imageUrl?: string;
  ingredients: CreateRecipeIngredientPayload[];
  steps: string[];
}

export interface AdminRecipeIngredient {
  productId: string;
  productName: string;
  quantity: number;
  unit: string;
  isOptional: boolean;
}

export interface AdminRecipeItem {
  id: string;
  title: string;
  localizedTitle?: string;
  imageUrl?: string | null;
  prepTimeMinutes: number;
  servings: number;
  calories?: number | null;
  ingredientsCount: number;
  diets: DietDto[];
  likesCount: number;
  dislikesCount: number;
  favoritesCount: number;
  approvalPercentage?: number | null;
  needsAttention: boolean;
  createdAt: string;
}

export interface AdminRecipeKpis {
  officialRecipesCount: number;
  communityRecipesCount: number;
  totalLikes: number;
  totalDislikes: number;
  approvalPercentage?: number | null;
  totalFavoritesCount: number;
  needsAttentionCount: number;
}

export interface AdminRecipeTranslation {
  title: string;
  steps: string[];
}

export interface AdminRecipeEdit {
  id: string;
  title: string;
  imageUrl: string | null;
  servings: number;
  prepTimeMinutes: number;
  calories: number | null;
  dietIds: string[];
  steps: string[];
  ingredients: AdminRecipeIngredient[];
  translations?: Record<string, AdminRecipeTranslation>;
}

export type AdminRecipeEditPayload = Omit<AdminRecipeEdit, 'id'>;