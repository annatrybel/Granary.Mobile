import { Component, ChangeDetectionStrategy, HostListener, OnInit, inject, signal } from '@angular/core';
import { RouterOutlet, RouterLink, RouterLinkActive, Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import {
  AuthService,
  APP_ICONS,
  ThemeService,
  TranslationService,
  SupportedLang,
  TranslatePipe,
  ConfirmModalComponent,
  LanguageFlagComponent,
} from '@granary/shared';
import { AdminTranslationSyncService } from '../shared/services/admin-translation-sync.service';

@Component({
  selector: 'app-admin-layout',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    APP_ICONS,
    TranslatePipe,
    ConfirmModalComponent,
    LanguageFlagComponent,
  ],
  templateUrl: './admin-layout.component.html',
  styleUrl: './admin-layout.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class AdminLayoutComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  readonly themeService = inject(ThemeService);
  readonly translationService = inject(TranslationService);
  readonly translationSync = inject(AdminTranslationSyncService);

  readonly isCollapsed = signal<boolean>(false);
  readonly isLogoutModalOpen = signal<boolean>(false);
  readonly isLanguageDropdownOpen = signal<boolean>(false);

  ngOnInit(): void {
    this.translationSync.loadStatus();
  }

  triggerAiSync(): void {
    this.translationSync.triggerSync();
  }

  stageLabelKey(stage: string | null): 'admin.aiSync.stageQueued' | 'admin.aiSync.stageProducts' | 'admin.aiSync.stageCategories' | 'admin.aiSync.stageDiets' | 'admin.aiSync.stageRecipes' {
    switch (stage) {
      case 'products': return 'admin.aiSync.stageProducts';
      case 'categories': return 'admin.aiSync.stageCategories';
      case 'diets': return 'admin.aiSync.stageDiets';
      case 'recipes': return 'admin.aiSync.stageRecipes';
      default: return 'admin.aiSync.stageQueued';
    }
  }

  toggleSidebar(): void {
    this.isCollapsed.update(val => !val);
  }

  toggleTheme(): void {
    const nextMode = this.themeService.isDark() ? 'light' : 'dark';
    this.themeService.setTheme(nextMode, true);
  }

  toggleLanguageDropdown(event?: Event): void {
    event?.stopPropagation();
    this.isLanguageDropdownOpen.update((open) => !open);
  }

  closeLanguageDropdown(): void {
    this.isLanguageDropdownOpen.set(false);
  }

  selectLanguage(code: SupportedLang): void {
    this.isLanguageDropdownOpen.set(false);
    void this.translationService.setLanguage(code, true);
  }

  @HostListener('document:keydown.escape')
  onEscapeKey(): void {
    if (this.isLanguageDropdownOpen()) {
      this.isLanguageDropdownOpen.set(false);
    }
  }

  openLogoutModal(): void {
    this.isLogoutModalOpen.set(true);
  }

  closeLogoutModal(): void {
    this.isLogoutModalOpen.set(false);
  }

  confirmLogout(): void {
    this.isLogoutModalOpen.set(false);
    this.authService.logout();
    this.router.navigate(['/login']);
  }
}
