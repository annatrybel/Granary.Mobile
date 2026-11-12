import { Component, ChangeDetectionStrategy, inject, signal, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService, extractApiError } from '@granary/shared';

@Component({
  selector: 'app-admin-login',
  standalone: true,
  imports: [CommonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-login.component.html'
})
export class AdminLoginComponent {
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly identifier = signal<string>('');
  readonly password = signal<string>('');
  readonly showPassword = signal<boolean>(false);
  readonly isLoading = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);

  togglePasswordVisibility(): void {
    this.showPassword.update(v => !v);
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
        const msg = extractApiError(err, 'Brak uprawnień lub błędne dane logowania.');
        this.errorMessage.set(msg);
        this.cdr.markForCheck();
      }
    });
  }
}