import { Component, ChangeDetectionStrategy, inject, output, signal, DestroyRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, debounceTime, distinctUntilChanged, map, of, switchMap, tap } from 'rxjs';
import { APP_ICONS } from '@granary/shared';
import { AdminProductsService, CatalogProductDto } from '../../../products/services/admin-products.service';

const MIN_QUERY_LENGTH = 2;
const RESULTS_LIMIT = 8;

@Component({
  selector: 'app-admin-product-picker',
  standalone: true,
  imports: [CommonModule, APP_ICONS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="relative">
      <div class="flex items-center h-11 bg-neutral-100/60 focus-within:bg-white border border-neutral-200/80 focus-within:border-[#536500] rounded-xl px-3.5 transition-all">
        <svg lucideSearch [size]="16" class="text-neutral-400 shrink-0 mr-2.5 pointer-events-none"></svg>
        <input
          type="text"
          [value]="query()"
          (input)="onInput($event)"
          [placeholder]="placeholder"
          aria-label="Szukaj produktu w katalogu"
          autocomplete="off"
          class="flex-1 min-w-0 bg-transparent border-none outline-none text-xs font-medium text-neutral-900 placeholder:text-neutral-400" />
      </div>

      @if (isOpen()) {
        <ul class="absolute z-20 left-0 right-0 mt-1 max-h-64 overflow-y-auto bg-white border border-neutral-200 rounded-2xl shadow-xl py-1.5 list-none m-0 p-1.5 divide-y divide-neutral-100">
          @if (isLoading()) {
            <li class="px-3 py-3 text-xs text-neutral-400 font-medium text-center">
              Szukam w oficjalnym katalogu…
            </li>
          } @else {
            @for (product of results(); track product.id) {
              <li class="px-3 py-2 rounded-xl hover:bg-neutral-50 flex items-center justify-between gap-3 transition-colors border-none">
                <div class="flex flex-col min-w-0 flex-1">
                  <span class="text-xs font-bold text-neutral-900 truncate">{{ product.name }}</span>
                  <span class="text-[11px] text-neutral-400 truncate">{{ product.categoryName }}</span>
                </div>

                <button 
                  type="button" 
                  (click)="select(product)"
                  class="h-7 px-3 rounded-lg bg-[#536500] hover:bg-[#435200] text-white font-bold text-[11px] flex items-center gap-1 shrink-0 transition-all cursor-pointer border-none active:scale-95 shadow-2xs">
                  <svg lucidePlus [size]="12"></svg>
                  <span>Dodaj</span>
                </button>
              </li>
            } @empty {
              <li class="p-2 border-none">
                <div class="flex flex-col gap-2 text-center py-2">
                  <span class="text-xs text-neutral-400">Brak takiego składnika w oficjalnym katalogu.</span>
                  
                  @if (query().trim().length >= 2) {
                    <button 
                      type="button" 
                      (click)="requestCreateNew()"
                      class="w-full text-left p-3 rounded-xl bg-[#536500]/10 hover:bg-[#536500]/15 text-[#536500] font-bold text-xs flex items-center justify-between gap-2 cursor-pointer border border-[#536500]/25 transition-all">
                      <div class="flex items-center gap-2 min-w-0">
                        <svg lucidePlus [size]="15" class="shrink-0"></svg>
                        <span class="truncate">Utwórz produkt „{{ query().trim() }}”</span>
                      </div>
                      <span class="text-[10px] uppercase tracking-wider font-extrabold bg-[#536500] text-white px-2 py-0.5 rounded-md shrink-0">
                        Nowy
                      </span>
                    </button>
                  }
                </div>
              </li>
            }
          }
        </ul>
      }
    </div>
  `
})
export class AdminProductPickerComponent {
  private readonly productsService = inject(AdminProductsService);

  readonly placeholder = 'Dodaj składnik – wpisz nazwę produktu…';

  readonly selected = output<CatalogProductDto>();
  readonly createRequested = output<string>();

  readonly query = signal('');
  readonly results = signal<CatalogProductDto[]>([]);
  readonly isOpen = signal(false);
  readonly isLoading = signal(false);

  private readonly queries$ = new Subject<string>();

  constructor() {
    this.queries$
      .pipe(
        debounceTime(250),
        distinctUntilChanged(),
        tap(q => {
          const shouldSearch = q.length >= MIN_QUERY_LENGTH;
          this.isOpen.set(shouldSearch);
          this.isLoading.set(shouldSearch);
        }),
        switchMap(q =>
          q.length < MIN_QUERY_LENGTH
            ? of(null)
            : this.productsService.getProducts(1, RESULTS_LIMIT, q).pipe(
                map((res: any) => {
                  const items: CatalogProductDto[] = Array.isArray(res) ? res : (res?.items ?? []);
                  const officialOnly = items.filter((p: any) => !p.isCustom && !p.createdByUserId);
                  return { ...res, items: officialOnly };
                }),
                catchError(() => of(null))
              )
        ),
        takeUntilDestroyed(inject(DestroyRef))
      )
      .subscribe(page => {
        this.results.set(page?.items ?? []);
        this.isLoading.set(false);
      });
  }

  onInput(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.query.set(value);
    this.queries$.next(value.trim());
  }

  select(product: CatalogProductDto): void {
    this.selected.emit(product);
    this.query.set('');
    this.results.set([]);
    this.isOpen.set(false);
    this.queries$.next('');
  }

  requestCreateNew(): void {
    this.createRequested.emit(this.query().trim());
    this.isOpen.set(false);
  }
}