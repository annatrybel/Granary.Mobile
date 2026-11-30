import {
  Component,
  ElementRef,
  input,
  output,
  inject,
  signal,
  computed,
  HostListener,
  DestroyRef,
  ChangeDetectionStrategy
} from '@angular/core';
import { CommonModule } from '@angular/common';
import { Subject, of } from 'rxjs';
import { debounceTime, distinctUntilChanged, switchMap, catchError, tap } from 'rxjs/operators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import {
  CatalogProductDto,
  TranslatePipe,
  TranslationService,
  APP_ICONS,
} from '@granary/shared';
import { PantryService } from '../../../inventory/services/pantry.service';


@Component({
  selector: 'app-catalog-search-bar',
  standalone: true,
  imports: [CommonModule, TranslatePipe, APP_ICONS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './catalog-search-bar.component.html'
})
export class CatalogSearchBarComponent {
  private readonly elementRef = inject(ElementRef<HTMLElement>);
  private readonly pantryService = inject(PantryService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly translationService = inject(TranslationService);

  placeholderKey = input<string>('search.defaultPlaceholder');
  fallbackPlaceholder = input<string>('Szukaj lub dodaj produkt...');
  excludePantry = input<boolean>(false);

  selectProduct = output<CatalogProductDto>();
  createCustom = output<string>();

  searchQuery = signal<string>('');
  catalogSuggestions = signal<CatalogProductDto[]>([]);
  isSearching = signal<boolean>(false);
  showSuggestions = signal<boolean>(false);

  hasQuery = computed(() => this.searchQuery().trim().length > 0);
  hasMinQuery = computed(() => this.searchQuery().trim().length >= 1);

  private readonly searchInput$ = new Subject<string>();
  private readonly searchCache = new Map<string, CatalogProductDto[]>();

  constructor() {
    this.searchInput$.pipe(
      debounceTime(80),
      distinctUntilChanged(),
      switchMap(term => {
        const trimmed = term.trim();
        if (trimmed.length < 1) {
          this.catalogSuggestions.set([]);
          this.isSearching.set(false);
          return of([]);
        }

        const lang = this.translationService.currentLang();
        const cacheKey = `${trimmed.toLowerCase()}_${this.excludePantry()}_${lang}`;

        if (this.searchCache.has(cacheKey)) {
          this.isSearching.set(false);
          return of(this.searchCache.get(cacheKey)!);
        }

        this.isSearching.set(true);

        return this.pantryService.searchCatalog(trimmed, undefined, this.excludePantry()).pipe(
          tap(results => this.searchCache.set(cacheKey, results || [])),
          catchError(() => of([]))
        );
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(results => {
      this.catalogSuggestions.set(results || []);
      this.isSearching.set(false);
      this.showSuggestions.set(true);
    });
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as Node | null;
    if (target && !this.elementRef.nativeElement.contains(target)) {
      this.showSuggestions.set(false);
    }
  }

  onInput(event: Event): void {
    const val = (event.target as HTMLInputElement).value;
    this.searchQuery.set(val);

    if (val.trim().length >= 1) {
      this.showSuggestions.set(true);
    } else {
      this.showSuggestions.set(false);
      this.catalogSuggestions.set([]);
    }

    this.searchInput$.next(val);
  }

  onFocus(): void {
    if (this.catalogSuggestions().length > 0 || this.hasMinQuery()) {
      this.showSuggestions.set(true);
    }
  }

  selectCatalog(prod: CatalogProductDto): void {
    this.searchCache.clear();
    this.selectProduct.emit(prod);
    this.resetSearch();
  }

  addCustom(): void {
    const query = this.searchQuery().trim();
    if (query) {
      this.searchCache.clear();
      this.createCustom.emit(query);
      this.resetSearch();
    }
  }

  resetSearch(): void {
    this.searchQuery.set('');
    this.showSuggestions.set(false);
    this.catalogSuggestions.set([]);
  }
}