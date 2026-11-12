import { Component, input, output, signal, inject, OnInit, ChangeDetectionStrategy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuthService, APP_ICONS, SwipeToCloseDirective, extractApiError } from '@granary/shared';
import { TranslatePipe } from '@granary/shared';


@Component({
  selector: 'app-forgot-password-modal',
  standalone: true,
  imports: [CommonModule, TranslatePipe, APP_ICONS, SwipeToCloseDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './forgot-password-modal.component.html',
  styleUrl: './forgot-password-modal.component.scss'
})
export class ForgotPasswordModalComponent implements OnInit {
  private readonly authService = inject(AuthService);

  initialEmail = input<string>('');
  closeModal = output<void>();

  email = signal<string>('');
  isLoading = signal<boolean>(false);
  isSuccess = signal<boolean>(false);
  errorMessage = signal<string | null>(null);

  ngOnInit(): void {
    if (this.initialEmail()) {
      this.email.set(this.initialEmail());
    }
  }

  onSubmit(): void {
    const emailVal = this.email().trim();
    if (!emailVal) return;

    this.isLoading.set(true);
    this.errorMessage.set(null);

    this.authService.requestPasswordReset(emailVal).subscribe({
      next: () => {
        this.isLoading.set(false);
        this.isSuccess.set(true);
      },
      error: (err) => {
        this.isLoading.set(false);
        this.errorMessage.set(extractApiError(err, 'Nie udało się wysłać linku. Spróbuj ponownie.'));
      }
    });
  }
}