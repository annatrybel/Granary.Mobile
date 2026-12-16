import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { API_BASE_URL, provideTranslations, TranslationService } from '@granary/shared';
import pl from '../../../i18n/pl.json';
import { AppDatabase } from '../../../core/db/app-database';
import { SyncService } from '../../../core/services/sync.service';
import { MealPlanSheetComponent } from './meal-plan-sheet.component';

describe('MealPlanSheetComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MealPlanSheetComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: '/api' },
        { provide: AppDatabase, useValue: {} },
        { provide: SyncService, useValue: {} },
        provideTranslations({
          pl: () => Promise.resolve(pl),
        }),
      ],
    }).compileComponents();

    await TestBed.inject(TranslationService).setLanguage('pl', false);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('fetches GET /api/recipes/meal-plan with initial filters and renders returned recipes', () => {
    const fixture = TestBed.createComponent(MealPlanSheetComponent);
    fixture.componentRef.setInput('initialDietId', 'diet-1');
    fixture.componentRef.setInput('initialMaxTime', 30);
    const selectSpy = vi.fn();
    fixture.componentInstance.selectRecipe.subscribe(selectSpy);

    fixture.detectChanges();

    const req = httpMock.expectOne(
      r =>
        r.method === 'GET' &&
        r.url === '/api/recipes/meal-plan' &&
        r.params.get('maxCalories') === '2000' &&
        r.params.get('dietId') === 'diet-1' &&
        r.params.get('maxTime') === '30'
    );
    req.flush({
      maxCalories: 2000,
      totalCalories: 1450,
      totalScore: 18,
      expiringIngredientsSavedCount: 2,
      skippedWithoutCaloriesCount: 0,
      recipes: [
        {
          recipeId: 'rec-1',
          title: 'Makaron z pomidorami',
          imageUrl: null,
          prepTimeMinutes: 20,
          servings: 2,
          calories: 650,
          score: 10,
          expiringIngredientsSaved: 1,
          diets: [],
        },
      ],
    });

    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('1450 / 2000 kcal');
    expect(el.textContent).toContain('Makaron z pomidorami');

    const recipeBtn = Array.from(el.querySelectorAll('button')).find(b =>
      b.textContent?.includes('Makaron z pomidorami')
    );
    expect(recipeBtn).toBeTruthy();
    recipeBtn!.click();
    expect(selectSpy).toHaveBeenCalledWith('rec-1');
  });
});
