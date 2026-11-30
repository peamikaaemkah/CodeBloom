import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';

export const authGuard: CanActivateFn = (route) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (!auth.isLoggedIn()) {
    router.navigate(['/home']);
    return false;
  }

  const requiredRole = route.data?.['role'];
  const user = auth.currentUser();

  if (requiredRole && user?.role !== requiredRole) {
    if (user?.role === 'ADMIN') {
      router.navigate(['/admin']);
    } else {
      router.navigate(['/app/dashboard']);
    }
    return false;
  }

  return true;
};
