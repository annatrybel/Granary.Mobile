import { Component, ChangeDetectionStrategy, inject, signal, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import {
  APP_ICONS,
  AuthService,
  LanguageFlagComponent,
  SupportedLang,
  ThemeService,
  TranslatePipe,
  TranslationService,
  extractApiError,
} from '@granary/shared';

@Component({
  selector: 'app-admin-login',
  standalone: true,
  imports: [CommonModule, TranslatePipe, LanguageFlagComponent, APP_ICONS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-login.component.html'
})
export class AdminLoginComponent {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  protected readonly translationService = inject(TranslationService);
  protected readonly themeService = inject(ThemeService);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly identifier = signal<string>('');
  readonly password = signal<string>('');
  readonly showPassword = signal<boolean>(false);
  readonly isLoading = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);

  readonly isForgotMode = signal<boolean>(false);
  readonly resetEmail = signal<string>('');
  readonly isResetLoading = signal<boolean>(false);
  readonly resetSent = signal<boolean>(false);
  readonly resetError = signal<string | null>(null);

  readonly languages: readonly { code: SupportedLang; label: string }[] = [
    { code: 'pl', label: 'PL' },
    { code: 'en', label: 'EN' },
  ];

  selectLanguage(code: SupportedLang): void {
    void this.translationService.setLanguage(code, false);
  }

  toggleTheme(): void {
    this.themeService.setTheme(this.themeService.isDark() ? 'light' : 'dark', false);
  }

  togglePasswordVisibility(): void {
    this.showPassword.update(v => !v);
  }

  openForgotMode(): void {
    this.isForgotMode.set(true);
    this.resetSent.set(false);
    this.resetError.set(null);
    const current = this.identifier().trim();
    if (current.includes('@')) {
      this.resetEmail.set(current);
    }
  }

  closeForgotMode(): void {
    this.isForgotMode.set(false);
    this.resetSent.set(false);
    this.resetError.set(null);
  }

  onRequestReset(): void {
    const email = this.resetEmail().trim();
    if (!email) return;

    this.resetError.set(null);
    this.isResetLoading.set(true);

    this.authService.requestPasswordReset(email).subscribe({
      next: () => {
        this.isResetLoading.set(false);
        this.resetSent.set(true);
        this.cdr.markForCheck();
      },
      error: (err: HttpErrorResponse) => {
        this.isResetLoading.set(false);
        this.resetError.set(
          extractApiError(err, this.translationService.translate('admin.login.resetErrorFallback'))
        );
        this.cdr.markForCheck();
      }
    });
  }

  onSubmit(): void {
    if (!this.identifier().trim() || !this.password()) return;

    this.errorMessage.set(null);
    this.isLoading.set(true);

    this.authService.adminLogin({
      identifier: this.identifier().trim(),
      password: this.password()
    }).subscribe({
      next: () => {
        this.isLoading.set(false);
        this.router.navigate(['/users']);
      },
      error: (err: HttpErrorResponse) => {
        this.isLoading.set(false);
        const msg = extractApiError(
          err,
          this.translationService.translate('admin.login.loginErrorFallback')
        );
        this.errorMessage.set(msg);
        this.cdr.markForCheck();
      }
    });
  }
}
