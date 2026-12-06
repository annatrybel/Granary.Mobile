import { Component, ChangeDetectionStrategy, inject, signal, computed, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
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
  selector: 'app-admin-reset-password',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslatePipe, LanguageFlagComponent, APP_ICONS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-reset-password.component.html'
})
export class AdminResetPasswordComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  protected readonly translationService = inject(TranslationService);
  protected readonly themeService = inject(ThemeService);
  private readonly cdr = inject(ChangeDetectorRef);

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

  readonly token = signal<string>('');
  readonly email = signal<string>('');
  readonly password = signal<string>('');
  readonly confirmPassword = signal<string>('');
  readonly showPassword = signal<boolean>(false);

  readonly isLoading = signal<boolean>(false);
  readonly isSuccess = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);

  readonly hasValidParams = computed(() => !!this.token() && !!this.email());
  readonly isMismatch = computed(() => this.confirmPassword().length > 0 && this.password() !== this.confirmPassword());
  readonly canSubmit = computed(() =>
    this.hasValidParams() &&
    this.password().length >= 8 &&
    this.password() === this.confirmPassword() &&
    !this.isLoading()
  );

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    this.token.set(params.get('token') ?? '');
    this.email.set(params.get('email') ?? '');

    this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });
  }

  togglePasswordVisibility(): void {
    this.showPassword.update(v => !v);
  }

  onSubmit(): void {
    if (!this.canSubmit()) return;

    this.isLoading.set(true);
    this.errorMessage.set(null);

    this.authService.resetPassword({
      email: this.email(),
      token: this.token(),
      newPassword: this.password()
    }).subscribe({
      next: () => {
        this.isLoading.set(false);
        this.isSuccess.set(true);
        this.cdr.markForCheck();
      },
      error: (err: HttpErrorResponse) => {
        this.isLoading.set(false);
        this.errorMessage.set(
          extractApiError(err, this.translationService.translate('admin.reset.errorFallback'))
        );
        this.cdr.markForCheck();
      }
    });
  }
}
