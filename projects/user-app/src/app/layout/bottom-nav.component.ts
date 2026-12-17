import { Component, ChangeDetectionStrategy } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TranslatePipe, TranslationKey } from '@granary/shared';

interface NavTab {
  path: string;
  key: TranslationKey;
  icon: string;
  exact: boolean;
}

@Component({
  selector: 'app-bottom-nav',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="fixed bottom-0 w-full z-[60] pb-safe mb-4 flex justify-center pointer-events-none px-3">
      <div class="pointer-events-auto relative w-full max-w-[342px] md:max-w-lg h-[72px] bg-app-surface/90 backdrop-blur-2xl rounded-full flex items-center justify-between p-2 shadow-xl border border-app-border transition-colors duration-200">
        
        @for (tab of tabs; track tab.path) {
          <a [routerLink]="tab.path" 
             routerLinkActive="active-tab"
             #rla="routerLinkActive"
             [routerLinkActiveOptions]="{ exact: tab.exact }"
             class="relative flex-1 h-[56px] rounded-full flex flex-col items-center justify-center gap-0.5 transition-colors duration-150 no-underline cursor-pointer select-none"
             [class.bg-app-brand]="rla.isActive"
             [class.text-white]="rla.isActive"
             [class.shadow-md]="rla.isActive"
             [class.shadow-app-brand/30]="rla.isActive"
             [class.text-app-muted]="!rla.isActive"
             [class.hover:text-app-text]="!rla.isActive">
            
            <img 
              [src]="'/icons/' + tab.icon + '.svg'" 
              [alt]="tab.key | t"
              loading="eager" 
              decoding="sync"
              class="w-5 h-5 object-contain transition-all"
              [class.brightness-0]="rla.isActive"
              [class.invert]="rla.isActive"
              [class.dark:brightness-0]="!rla.isActive"
              [class.dark:invert]="!rla.isActive"
              [class.opacity-60]="!rla.isActive"
            />
            
            <span class="text-[9px] leading-[11px] tracking-[0.5px] uppercase"
                  [class.font-extrabold]="rla.isActive"
                  [class.font-semibold]="!rla.isActive">
              {{ tab.key | t }}
            </span>
          </a>
        }

      </div>
    </nav>
  `
})
export class BottomNavComponent {
  readonly tabs: readonly NavTab[] = [
    { path: '/pulpit', key: 'nav.dashboard', icon: 'home', exact: true },
    { path: '/magazyn', key: 'nav.inventory', icon: 'inventory', exact: false },
    { path: '/przepisy', key: 'nav.recipes', icon: 'recipes', exact: false },
    { path: '/zakupy', key: 'nav.shopping', icon: 'shopping', exact: false }
  ];
}
