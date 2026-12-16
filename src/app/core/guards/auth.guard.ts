import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of, switchMap } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { CurrentUserService } from '../auth/current-user.service';

export const authGuard: CanActivateFn = () => {
  const authService = inject(AuthService);
  const currentUserService = inject(CurrentUserService);
  const router = inject(Router);

  // Access token already available
  if (authService.isAuthenticated()) {
    // Profile already loaded
    if (currentUserService.isLoaded()) {
      return true;
    }

    // Load profile without refreshing the token again
    return currentUserService.loadCurrentUser().pipe(
      map(() => true),
      catchError(() => of(true)),
    );
  }

  // Browser refresh: restore authentication first
  return authService.refreshToken().pipe(
    switchMap(() => currentUserService.loadCurrentUser()),
    map(() => true),
    catchError(() => {
      if (authService.isAuthenticated()) {
        return of(true);
      }

      return of(router.createUrlTree(['/login']));
    }),
  );
};
