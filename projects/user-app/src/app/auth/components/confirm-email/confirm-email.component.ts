import { Component, ChangeDetectionStrategy, inject, signal, OnInit, ChangeDetectorRef } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService, APP_ICONS, extractApiError } from '@granary/shared';

@Component({
  selector: 'app-confirm-email',
  standalone: true,
  imports: [RouterLink, APP_ICONS],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './confirm-email.component.html'
})
export class ConfirmEmailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly isLoading = signal<boolean>(true);
  readonly isSuccess = signal<boolean>(false);
  readonly errorMessage = signal<string | null>(null);

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    const token = params.get('token');
    const email = params.get('email');

    this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });

    if (!token || !email) {
      this.isLoading.set(false);
      this.errorMessage.set('Brak wymaganych parametrów aktywacyjnych w linku.');
      return;
    }

    this.authService.confirmEmail({ email, token }).subscribe({
      next: () => {
        this.isLoading.set(false);
        this.isSuccess.set(true);
        this.cdr.markForCheck();
      },
      error: (err: HttpErrorResponse) => {
        this.isLoading.set(false);
        this.errorMessage.set(extractApiError(err, 'Link aktywacyjny wygasł lub jest niepoprawny.'));
        this.cdr.markForCheck();
      }
    });
  }
}