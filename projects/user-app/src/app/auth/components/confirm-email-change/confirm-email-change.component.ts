import { Component, ChangeDetectionStrategy, ChangeDetectorRef, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService, ProfileService, TranslatePipe, TranslationService, extractApiError } from '@granary/shared';

@Component({
  selector: 'app-confirm-email-change',
  standalone: true,
  imports: [CommonModule, RouterLink, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './confirm-email-change.component.html'
})
export class ConfirmEmailChangeComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly profileService = inject(ProfileService);
  private readonly authService = inject(AuthService);
  private readonly translationService = inject(TranslationService);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly status = signal<'loading' | 'success' | 'error'>('loading');
  readonly errorMessage = signal<string>('');

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    const userId = params.get('userId') ?? '';
    const newEmail = params.get('newEmail') ?? '';
    const token = params.get('token') ?? '';

    this.router.navigate([], { relativeTo: this.route, queryParams: {}, replaceUrl: true });

    if (!userId || !newEmail || !token) {
      this.status.set('error');
      this.errorMessage.set(this.translationService.translate('emailChange.invalidLink'));
      this.cdr.markForCheck();
      return;
    }

    this.profileService.confirmEmailChange(userId, newEmail, token).subscribe({
      next: () => {
        this.authService.logout();
        this.status.set('success');
        this.cdr.markForCheck();
      },
      error: (err: HttpErrorResponse) => {
        this.status.set('error');
        this.errorMessage.set(extractApiError(err, this.translationService.translate('emailChange.expiredLink')));
        this.cdr.markForCheck();
      }
    });
  }
}
