import { Component, signal, ChangeDetectionStrategy, inject, OnInit, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink, ActivatedRoute } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService, APP_ICONS, AuthMode, TranslatePipe, extractApiError } from '@granary/shared';
import { ForgotPasswordModalComponent } from './components/forgot-password-modal/forgot-password-modal.component';

@Component({
  selector: 'app-auth',
  standalone: true,
  imports: [CommonModule, RouterLink, ForgotPasswordModalComponent, TranslatePipe, APP_ICONS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './auth.component.html'
})
export class AuthComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly authService = inject(AuthService);
  private readonly cdr = inject(ChangeDetectorRef);

  mode = signal<AuthMode>('login');
  showPassword = signal<boolean>(false);
  rememberMe = signal<boolean>(true);

  identifier = signal<string>('');
  email = signal<string>('');
  password = signal<string>('');

  isForgotPasswordOpen = signal<boolean>(false);
  isLoading = signal<boolean>(false);
  registrationSuccess = signal<boolean>(false);
  errorMessage = signal<string | null>(null);

  ngOnInit(): void {
    const modeParam = this.route.snapshot.queryParamMap.get('mode');
    if (modeParam === 'register' || modeParam === 'login') {
      this.mode.set(modeParam);
    }
    const fragmentParams = new URLSearchParams(this.route.snapshot.fragment ?? '');
    const token = fragmentParams.get('token');
    const refreshToken = fragmentParams.get('refreshToken') ?? undefined;
    if (token) {
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', window.location.pathname);
      }
      if (this.authService.completeExternalLogin(token, refreshToken)) {
        this.navigateAfterLogin();
      } else {
        this.router.navigate(['/auth'], { replaceUrl: true });
      }
      return;
    }

    const errorFromUrl = this.route.snapshot.queryParamMap.get('error');
    if (errorFromUrl) {
      this.errorMessage.set(decodeURIComponent(errorFromUrl));
      this.cdr.markForCheck();
    }
  }

  setMode(newMode: AuthMode): void {
    this.mode.set(newMode);
    this.errorMessage.set(null);
    this.registrationSuccess.set(false);
  }

  togglePasswordVisibility(): void {
    this.showPassword.update(prev => !prev);
  }

  onSubmit(): void {
    this.errorMessage.set(null);
    this.isLoading.set(true);

    if (this.mode() === 'login') {
      this.authService.login({
        identifier: this.identifier().trim(),
        password: this.password()
      }).subscribe({
        next: () => {
          this.isLoading.set(false);
          this.navigateAfterLogin();
        },
        error: (err: HttpErrorResponse) => {
          this.isLoading.set(false);
          const msg = extractApiError(err, 'Błędne dane logowania lub konto nieaktywne.');
          this.errorMessage.set(msg);
          this.cdr.markForCheck();
        }
      });
    } else {
      // Rejestracja Wariant 2: Przekazujemy wyłącznie adres e-mail
      this.authService.register({
        email: this.email().trim()
      }).subscribe({
        next: () => {
          this.isLoading.set(false);
          this.registrationSuccess.set(true);
          this.cdr.markForCheck();
        },
        error: (err: HttpErrorResponse) => {
          this.isLoading.set(false);
          const msg = extractApiError(err, 'Nie udało się wysłać linku rejestracyjnego.');
          this.errorMessage.set(msg);
          this.cdr.markForCheck();
        }
      });
    }
  }

  loginWithGoogle(): void {
    this.authService.startExternalLogin('Google');
  }

  openForgotPassword(): void {
    this.isForgotPasswordOpen.set(true);
  }

  closeForgotPassword(): void {
    this.isForgotPasswordOpen.set(false);
  }
  private navigateAfterLogin(): void {
    const pendingJoin = localStorage.getItem('granary_pending_join');
    if (pendingJoin) {
      localStorage.removeItem('granary_pending_join');
      this.router.navigate(['/join', pendingJoin], { replaceUrl: true });
    } else {
      this.router.navigate(['/pulpit'], { replaceUrl: true });
    }
  }
}