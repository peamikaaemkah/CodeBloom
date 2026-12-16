import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { API_BASE_URL } from '../api-config';
import { AuthService } from '../services/auth.service';

// When our API answers 401 (expired or invalid token), drop the stored session
// and send the user back to the home page so they can log in again.
// The login request itself is left alone: its 401 means a wrong password.
export const authExpiredInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);

  return next(req).pipe(
    catchError((err: unknown) => {
      const isOurApi = req.url.startsWith(API_BASE_URL);
      const isLoginCall = req.url.startsWith(`${API_BASE_URL}/auth/login`);
      if (err instanceof HttpErrorResponse && err.status === 401 && isOurApi && !isLoginCall && auth.getToken()) {
        auth.logout();
      }
      return throwError(() => err);
    })
  );
};
