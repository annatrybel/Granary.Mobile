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

  it('opens with default values without requesting a meal plan', () => {
    const fixture = TestBed.createComponent(MealPlanSheetComponent);
    fixture.componentRef.setInput('initialDietId', 'diet-1');
    fixture.detectChanges();

    expect(fixture.componentInstance.maxCalories()).toBe(2000);
    expect(fixture.componentInstance.dietId()).toBe('diet-1');
    expect(fixture.componentInstance.maxTime()).toBeNull();
    expect(fixture.componentInstance.isLoading()).toBe(false);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Wybierz limit kalorii oraz opcjonalne filtry i kliknij Generuj.',
    );
    httpMock.expectNone('/api/recipes/meal-plan');
  });

  it('fetches a meal plan only when generate is called and renders returned recipes', () => {
    const fixture = TestBed.createComponent(MealPlanSheetComponent);
    fixture.componentRef.setInput('initialDietId', 'diet-1');
    fixture.detectChanges();
    const selectSpy = vi.fn();
    fixture.componentInstance.selectRecipe.subscribe(selectSpy);

    fixture.componentInstance.setCaloriePreset(2500);
    fixture.componentInstance.maxTime.set(30);
    fixture.detectChanges();
    httpMock.expectNone('/api/recipes/meal-plan');

    fixture.componentInstance.generate();

    const req = httpMock.expectOne(
      r =>
        r.method === 'GET' &&
        r.url === '/api/recipes/meal-plan' &&
        r.params.get('maxCalories') === '2500' &&
        r.params.get('dietId') === 'diet-1' &&
        r.params.get('maxTime') === '30'
    );
    req.flush({
      maxCalories: 2500,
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
    expect(el.textContent).toContain('58%');
    expect(el.textContent).toContain('Makaron z pomidorami');

    const recipeBtn = Array.from(el.querySelectorAll('button')).find(b =>
      b.textContent?.includes('Makaron z pomidorami')
    );
    expect(recipeBtn).toBeTruthy();
    recipeBtn!.click();
    expect(selectSpy).toHaveBeenCalledWith('rec-1');
  });

  it('hides the calorie progress summary when the generated plan is empty', () => {
    const fixture = TestBed.createComponent(MealPlanSheetComponent);
    fixture.detectChanges();
    fixture.componentInstance.generate();

    httpMock.expectOne(r => r.url === '/api/recipes/meal-plan').flush({
      maxCalories: 2000,
      totalCalories: 0,
      totalScore: 0,
      expiringIngredientsSavedCount: 0,
      skippedWithoutCaloriesCount: 0,
      recipes: [],
    });
    fixture.detectChanges();

    const element = fixture.nativeElement as HTMLElement;
    const text = element.textContent ?? '';
    expect(text).not.toContain('0 / 2000 kcal');
    expect(text).not.toContain('0%');
    expect(element.querySelector('div.h-2')).toBeNull();
  });
});
