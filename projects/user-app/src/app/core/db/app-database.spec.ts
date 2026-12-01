import Dexie from 'dexie';
import { IDBKeyRange, indexedDB } from 'fake-indexeddb';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppDatabase } from './app-database';

Dexie.dependencies.indexedDB = indexedDB;
Dexie.dependencies.IDBKeyRange = IDBKeyRange;

describe('AppDatabase.clearLocalizedCache', () => {
  let db: AppDatabase;

  beforeEach(async () => {
    TestBed.configureTestingModule({});
    db = TestBed.inject(AppDatabase);
    await Promise.all([
      db.products.clear(),
      db.shoppingLists.clear(),
      db.recipes.clear(),
      db.recipeDetails.clear(),
      db.suggestedRecipes.clear(),
    ]);
  });

  it('clears language-sensitive recipe tables while preserving products and shopping lists', async () => {
    await db.products.put({
      id: 'p1',
      name: 'Mleko',
      isCustom: false,
      quantity: 1,
      unit: 'l',
      isSynced: true,
      updatedAt: Date.now(),
    });
    await db.shoppingLists.put({
      id: 'l1',
      name: 'Główna lista',
      isMain: true,
      items: [],
      isSynced: true,
      updatedAt: Date.now(),
    });
    await db.recipes.put({
      recipeId: 'r1',
      title: 'Zupa',
      prepTimeMinutes: 20,
      servings: 2,
      matchPercentage: 100,
      ownedIngredientsCount: 1,
      totalIngredientsCount: 1,
      expiringIngredientsSaved: 0,
      canBeCookedNow: true,
      isFavorite: false,
      isCustom: false,
      missingIngredients: [],
      diets: [],
      isSynced: true,
      updatedAt: Date.now(),
    });
    await db.recipeDetails.put({
      id: 'r1',
      title: 'Zupa',
      instructions: '1. Gotuj',
      prepTimeMinutes: 20,
      servings: 2,
      calories: 200,
      diets: [],
      isFavorite: false,
      isCustom: false,
      likesCount: 0,
      dislikesCount: 0,
      userVote: null,
      ingredients: [],
      updatedAt: Date.now(),
    });
    await db.suggestedRecipes.put({
      recipeId: 'r1',
      title: 'Zupa',
      prepTimeMinutes: 20,
      servings: 2,
      matchPercentage: 100,
      ownedIngredientsCount: 1,
      totalIngredientsCount: 1,
      expiringIngredientsSaved: 0,
      canBeCookedNow: true,
      isFavorite: false,
      isCustom: false,
      missingIngredients: [],
      diets: [],
      rank: 0,
    });

    await db.clearLocalizedCache();

    expect(await db.recipes.count()).toBe(0);
    expect(await db.recipeDetails.count()).toBe(0);
    expect(await db.suggestedRecipes.count()).toBe(0);
    expect(await db.products.count()).toBe(1);
    expect(await db.shoppingLists.count()).toBe(1);
  });
});
