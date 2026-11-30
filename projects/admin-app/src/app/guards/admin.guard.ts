import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from '@granary/shared';

export const adminGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  const router = inject(Router);

  return authService.ensureValidSession('Administrator').pipe(
    map(isValid => (isValid ? true : router.createUrlTree(['/login'])))
  );
};