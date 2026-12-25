import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { map } from 'rxjs/operators';
import { AuthTokenService } from './auth-token.service';
import { ApiService } from './api.service';

export const authGuard: CanActivateFn = () => {
  const tokenService = inject(AuthTokenService);
  const apiService = inject(ApiService);
  const router = inject(Router);

  if (!tokenService.getToken()) {
    return router.createUrlTree(['/']);
  }

  return apiService.ensureBootstrapped().pipe(
    map((ok) => (ok ? true : router.createUrlTree(['/']))),
  );
};

export const guestGuard: CanActivateFn = () => {
  const tokenService = inject(AuthTokenService);
  const router = inject(Router);

  if (tokenService.getToken()) {
    return router.createUrlTree(['/dashboard']);
  }
  return true;
};
