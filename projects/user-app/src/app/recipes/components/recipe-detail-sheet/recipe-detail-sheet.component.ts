import {
  Component,
  input,
  output,
  signal,
  computed,
  inject,
  viewChild,
  effect,
  ChangeDetectionStrategy
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { RecipeDetailDto, APP_ICONS, SwipeToCloseDirective, PrettyUnitPipe } from '@granary/shared';
import { RecipeService, DeductedIngredientDto } from '../../services/recipe.service';
import { TranslatePipe } from '@granary/shared';
import { TranslationService } from '@granary/shared';
import { MediaUrlPipe } from '@granary/shared';

@Component({
  selector: 'app-recipe-detail-sheet',
  standalone: true,
  imports: [
    CommonModule, 
    TranslatePipe, 
    MediaUrlPipe, 
    PrettyUnitPipe, 
    APP_ICONS, 
    SwipeToCloseDirective
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './recipe-detail-sheet.component.html',
  styleUrl: './recipe-detail-sheet.component.scss'
})
export class RecipeDetailSheetComponent {
  private readonly recipeService = inject(RecipeService);
  protected readonly translationService = inject(TranslationService);

  recipe = input.required<RecipeDetailDto>();
  isFavorite = input<boolean>(false);

  closeSheet = output<void>();
  toggleFavorite = output<void>();
  recipeCooked = output<DeductedIngredientDto[]>();

  private readonly sheet = viewChild(SwipeToCloseDirective);
  readonly isCooking = signal<boolean>(false);

  readonly userVote = signal<boolean | null>(null);
  readonly likesCount = signal<number>(0);
  readonly dislikesCount = signal<number>(0);

  constructor() {
    effect(() => {
      const r = this.recipe();
      if (r) {
        this.userVote.set(r.userVote ?? null);
        this.likesCount.set(r.likesCount ?? 0);
        this.dislikesCount.set(r.dislikesCount ?? 0);
      }
    });
  }

  metaItems = computed(() => {
    const r = this.recipe();
    if (!r) return [];

    const minLabel = this.translationService.translate('common.min', 'min');
    const servingsLabel = this.translationService.translate('common.servingsPlural', 'porcje');

    const items = [
      { icon: 'clock', text: `${r.prepTimeMinutes} ${minLabel}` },
      { icon: 'users', text: `${r.servings} ${servingsLabel}` }
    ];

    if (r.calories != null) {
      items.push({ icon: 'flame', text: `${r.calories} kcal` });
    }

    return items;
  });

  instructionSteps = computed(() => {
    const raw = (this.recipe()?.instructions || '').trim();
    if (!raw) return [];

    let lines = raw.split(/\r?\n/).map(s => s.trim()).filter(s => s.length > 0);

    if (lines.length === 1 && /\d+[\.\)]\s+/.test(lines[0])) {
      lines = lines[0].split(/(?=\d+[\.\)]\s+)/).map(s => s.trim()).filter(s => s.length > 0);
    }

    return lines.map(s => s.replace(/^\d+[\.\)]\s*/, '').trim());
  });

  vote(isLike: boolean): void {
    const r = this.recipe();
    if (!r) return;

    const prevVote = this.userVote();
    const newVote = prevVote === isLike ? null : isLike;

    let likes = this.likesCount();
    let dislikes = this.dislikesCount();

    if (prevVote === true) likes--;
    if (prevVote === false) dislikes--;

    if (newVote === true) likes++;
    if (newVote === false) dislikes++;

    this.userVote.set(newVote);
    this.likesCount.set(Math.max(0, likes));
    this.dislikesCount.set(Math.max(0, dislikes));

    this.recipeService.voteRecipe(r.id, isLike).subscribe({
      next: (res: any) => {
        const result = res?.data ?? res?.result ?? res;
        if (result) {
          this.userVote.set(result.userVote);
          this.likesCount.set(result.likesCount);
          this.dislikesCount.set(result.dislikesCount);
        }
      },
      error: () => {
        this.userVote.set(prevVote);
        this.likesCount.set(r.likesCount ?? 0);
        this.dislikesCount.set(r.dislikesCount ?? 0);
      }
    });
  }

  onFavoriteClick(event: Event): void {
    event.stopPropagation();
    this.toggleFavorite.emit();
  }

  cookRecipe(): void {
    const r = this.recipe();
    if (!r || this.isCooking()) return;

    this.isCooking.set(true);
    const currentLang = this.translationService.currentLang() || 'pl';

    this.recipeService.cookRecipe(r.id, currentLang).subscribe({
      next: (deductedItems) => {
        this.isCooking.set(false);
        this.recipeCooked.emit(deductedItems);
        
        const sheet = this.sheet();
        if (sheet) sheet.requestClose();
        else this.closeSheet.emit();
      },
      error: () => {
        this.isCooking.set(false);
        alert(
          this.translationService.translate(
            'recipeDetail.cookError',
            'Nie udało się zaktualizować stanu spiżarni.'
          )
        );
      }
    });
  }
}