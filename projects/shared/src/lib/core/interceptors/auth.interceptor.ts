import {
  HttpContextToken,
  HttpErrorResponse,
  HttpInterceptorFn,
} from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { API_BASE_URL } from '../tokens/api-base-url.token';
import { AUTH_LOGIN_ROUTE } from '../tokens/auth-login-route.token';
import { AuthService } from '../services/auth.service';
import { TranslationService } from '../services/translation.service';

const RETRIED_AFTER_REFRESH = new HttpContextToken<boolean>(() => false);

function isAuthEndpoint(url: string, apiBaseUrl: string): boolean {
  return url.startsWith(`${apiBaseUrl}/authentication/`);
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const apiBaseUrl = inject(API_BASE_URL);
  const isApiRequest = req.url.startsWith(apiBaseUrl);

  if (!isApiRequest) {
    return next(req);
  }

  const authService = inject(AuthService);
  const translationService = inject(TranslationService);
  const router = inject(Router, { optional: true });
  const loginRoute = inject(AUTH_LOGIN_ROUTE, { optional: true });

  const token = authService.getToken();
  const currentLang = translationService.currentLang();
  const authEndpoint = isAuthEndpoint(req.url, apiBaseUrl);

  const headers: Record<string, string> = {
    'Accept-Language': currentLang,
  };

  if (token && !authEndpoint) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const authenticatedReq = req.clone({
    setHeaders: headers,
  });

  return next(authenticatedReq).pipe(
    catchError((err: unknown) => {
      if (
        !(err instanceof HttpErrorResponse) ||
        err.status !== 401 ||
        authenticatedReq.context.get(RETRIED_AFTER_REFRESH) ||
        authEndpoint
      ) {
        return throwError(() => err);
      }

      authService.syncTokensFromStorage();
      const latestToken = authService.getToken();
      if (latestToken && latestToken !== token) {
        const retriedReq = authenticatedReq.clone({
          context: authenticatedReq.context.set(RETRIED_AFTER_REFRESH, true),
          setHeaders: {
            Authorization: `Bearer ${latestToken}`,
          },
        });
        return next(retriedReq);
      }

      if (!authService.getRefreshToken()) {
        if (token) {
          authService.logout();
          if (loginRoute && router) {
            void router.navigateByUrl(loginRoute);
          }
        }
        return throwError(() => err);
      }

      return authService.refreshToken().pipe(
        switchMap(response => {
          const retriedReq = authenticatedReq.clone({
            context: authenticatedReq.context.set(RETRIED_AFTER_REFRESH, true),
            setHeaders: {
              Authorization: `Bearer ${response.token}`,
            },
          });
          return next(retriedReq);
        }),
        catchError(refreshError => {
          if (!authService.isAuthenticated() && loginRoute && router) {
            void router.navigateByUrl(loginRoute);
          }
          return throwError(() => refreshError);
        })
      );
    })
  );
};
