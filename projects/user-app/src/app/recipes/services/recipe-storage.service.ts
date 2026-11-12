import { Injectable, inject } from '@angular/core';
import { AppDatabase, OfflineRecipe } from '../../core/db/app-database';
import {
  RecipeMatchDto,
  RecipeDetailDto,
  VoteResultDto,
  CreateCustomRecipePayload,
  RecipeQueryParams,
  PagedRecipesResult
} from '@granary/shared';

@Injectable({
  providedIn: 'root'
})
export class RecipeStorageService {
  private readonly db = inject(AppDatabase);

  async getLocalRecipes(filters: RecipeQueryParams): Promise<PagedRecipesResult> {
    const query = filters.query?.trim().toLowerCase();
    let recipes: RecipeMatchDto[] = (await this.db.recipes.toArray()).map(recipe => ({
      ...recipe,
      diets: (recipe as any).diets ?? []
    }));

    recipes = recipes.filter(recipe =>
      (filters.scope !== 'favorites' || recipe.isFavorite) &&
      (filters.scope !== 'custom' || recipe.isCustom) &&
      (!query || recipe.title.toLowerCase().includes(query)) &&
      (!filters.maxTime || recipe.prepTimeMinutes <= filters.maxTime) &&
      this.matchesDiet(recipe, filters.dietId)
    );

    switch (filters.sortBy) {
      case 'time':
        recipes.sort((a, b) => a.prepTimeMinutes - b.prepTimeMinutes);
        break;
      case 'calories':
        recipes.sort((a, b) => (a.calories ?? Infinity) - (b.calories ?? Infinity));
        break;
      default:
        recipes.sort((a, b) =>
          Number(b.canBeCookedNow) - Number(a.canBeCookedNow) ||
          (b.expiringIngredientsSaved ?? 0) - (a.expiringIngredientsSaved ?? 0) ||
          b.matchPercentage - a.matchPercentage ||
          a.title.localeCompare(b.title)
        );
    }

    const start = (filters.page - 1) * filters.pageSize;
    return {
      items: recipes.slice(start, start + filters.pageSize),
      totalCount: recipes.length,
      page: filters.page,
      pageSize: filters.pageSize,
      hasMore: start + filters.pageSize < recipes.length
    };
  }

  async getLocalDetail(id: string): Promise<RecipeDetailDto | undefined> {
    return this.db.recipeDetails.get(id);
  }

  async getSuggestedRecipes(limit: number): Promise<RecipeMatchDto[]> {
    const cached = await this.db.suggestedRecipes.orderBy('rank').toArray();
    if (cached.length > 0) return cached.slice(0, limit);
    return this.rankForSuggestions(await this.db.recipes.toArray()).slice(0, limit);
  }

  rankForSuggestions<T extends RecipeMatchDto>(recipes: T[]): T[] {
    return [...recipes].sort((a, b) =>
      (b.expiringIngredientsSaved ?? 0) - (a.expiringIngredientsSaved ?? 0) ||
      (b.matchPercentage ?? 0) - (a.matchPercentage ?? 0)
    );
  }


  async cacheRecipes(recipes: RecipeMatchDto[]): Promise<void> {
    const now = Date.now();
    await this.db.recipes.bulkPut(recipes.map(recipe => ({ ...recipe, isSynced: true, updatedAt: now })));
  }

  async cacheDetail(detail: RecipeDetailDto, isSynced = true): Promise<void> {
    const existing = await this.db.recipes.get(detail.id);
    const summary: OfflineRecipe = {
      recipeId: detail.id,
      title: detail.title,
      imageUrl: detail.imageUrl,
      prepTimeMinutes: detail.prepTimeMinutes,
      servings: detail.servings,
      calories: detail.calories,
      diets: detail.diets ?? [],
      matchPercentage: existing?.matchPercentage ?? 0,
      ownedIngredientsCount: existing?.ownedIngredientsCount ?? 0,
      totalIngredientsCount: detail.ingredients?.length ?? 0,
      expiringIngredientsSaved: existing?.expiringIngredientsSaved ?? 0,
      canBeCookedNow: existing?.canBeCookedNow ?? false,
      isFavorite: detail.isFavorite,
      isCustom: detail.isCustom ?? true,
      missingIngredients: existing?.missingIngredients ?? [],
      isSynced,
      updatedAt: Date.now()
    } as any;

    await this.db.transaction('rw', this.db.recipes, this.db.recipeDetails, async () => {
      await this.db.recipes.put(summary);
      await this.db.recipeDetails.put({ ...detail, updatedAt: Date.now() } as any);
    });
  }

  async cacheSuggestions(suggestions: RecipeMatchDto[]): Promise<void> {
    await this.db.transaction('rw', this.db.suggestedRecipes, async () => {
      await this.db.suggestedRecipes.clear();
      await this.db.suggestedRecipes.bulkPut(suggestions.map((recipe, rank) => ({ ...recipe, rank })));
    });
  }

  async removeLocalRecipe(id: string): Promise<void> {
    await this.db.transaction('rw', this.db.recipes, this.db.recipeDetails, this.db.suggestedRecipes, async () => {
      await this.db.recipes.delete(id);
      await this.db.recipeDetails.delete(id);
      await this.db.suggestedRecipes.delete(id);
    });
  }

  async setLocalFavorite(id: string, isFavorite: boolean): Promise<void> {
    await this.db.recipes.update(id, { isFavorite });
    await this.db.recipeDetails.update(id, { isFavorite });
  }

  async calculateLocalVote(id: string, isLike: boolean): Promise<VoteResultDto> {
    const detail = await this.db.recipeDetails.get(id);
    let likes = detail?.likesCount ?? 0;
    let dislikes = detail?.dislikesCount ?? 0;
    const previous = detail?.userVote ?? null;

    if (previous === true) likes--;
    if (previous === false) dislikes--;

    const userVote = previous === isLike ? null : isLike;
    if (userVote === true) likes++;
    if (userVote === false) dislikes++;

    return { likesCount: Math.max(0, likes), dislikesCount: Math.max(0, dislikes), userVote };
  }

  async applyVoteResult(id: string, result: VoteResultDto): Promise<void> {
    await this.db.recipeDetails.update(id, {
      likesCount: result.likesCount,
      dislikesCount: result.dislikesCount,
      userVote: result.userVote
    });
  }

  buildLocalDetail(id: string, payload: CreateCustomRecipePayload): RecipeDetailDto {
    return {
      id,
      title: payload.title,
      instructions: payload.steps.map((step, index) => `${index + 1}. ${step}`).join('\n'),
      imageUrl: payload.imageUrl,
      prepTimeMinutes: payload.prepTimeMinutes,
      servings: payload.servings,
      calories: payload.calories ?? null,
      diets: [],
      isFavorite: false,
      isCustom: true,
      likesCount: 0,
      dislikesCount: 0,
      userVote: null,
      ingredients: payload.ingredients.map(ingredient => {
        const [, quantity = '1', unit = ''] = /^\s*([\d.,]+)\s*(.*)$/.exec(ingredient.quantity) ?? [];
        return {
          productId: ingredient.productId ?? '',
          productName: ingredient.name,
          quantity: Number(quantity.replace(',', '.')) || 1,
          unit: unit || 'szt.',
          isOptional: false,
          isOwnedInPantry: false
        };
      })
    };
  }

  mapDetail(raw: any, id: string): RecipeDetailDto {
    const ingredients = raw?.ingredients ?? raw?.Ingredients ?? [];
    return {
      id: raw?.id ?? raw?.Id ?? id,
      title: raw?.title ?? raw?.Title ?? '',
      instructions: raw?.instructions ?? raw?.Instructions ?? '',
      calories: raw?.calories ?? raw?.Calories ?? null,
      imageUrl: raw?.imageUrl ?? raw?.ImageUrl,
      prepTimeMinutes: raw?.prepTimeMinutes ?? raw?.PrepTimeMinutes ?? 15,
      servings: raw?.servings ?? raw?.Servings ?? 2,
      diets: raw?.diets ?? raw?.Diets ?? [],
      isFavorite: raw?.isFavorite ?? false,
      isCustom: raw?.isCustom ?? false,
      likesCount: raw?.likesCount ?? 0,
      dislikesCount: raw?.dislikesCount ?? 0,
      userVote: raw?.userVote ?? null,
      ingredients: ingredients.map((i: any) => ({
        productId: i.productId ?? i.ProductId,
        productName: i.productName ?? i.ProductName ?? 'Składnik',
        quantity: i.quantity ?? i.Quantity ?? 1,
        unit: i.unit ?? i.Unit ?? 'szt.',
        isOptional: !!(i.isOptional ?? i.IsOptional),
        isOwnedInPantry: !!(i.isOwnedInPantry ?? i.IsOwnedInPantry)
      }))
    };
  }

  private matchesDiet(recipe: RecipeMatchDto, requestedDietId: string | null | undefined): boolean {
    if (!requestedDietId) return true;
    return recipe.diets?.some(d => d.id === requestedDietId) ?? false;
  }
}