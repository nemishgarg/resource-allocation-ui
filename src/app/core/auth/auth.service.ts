import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, finalize, shareReplay, tap, throwError } from 'rxjs';
import { environment } from '../../../enviroments/environment';
import { AuthResponse, LoginRequest, UserRole } from './auth.models';
import { CurrentUserService } from './current-user.service';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly currentUserService = inject(CurrentUserService);

  private readonly apiUrl = `${environment.apiUrl}/auth`;

  private refreshRequest$?: Observable<AuthResponse>;

  // Private authentication state
  private readonly accessTokenState = signal<string | null>(null);
  private readonly rolesState = signal<UserRole[]>([]);

  // Public read-only state
  readonly accessToken = this.accessTokenState.asReadonly();
  readonly roles = this.rolesState.asReadonly();

  readonly isAuthenticated = computed(() => this.accessTokenState() !== null);

  readonly isAdmin = computed(() => this.rolesState().includes('ADMIN'));
  readonly isManager = computed(() => this.rolesState().includes('MANAGER'));
  readonly isEmployee = computed(() => this.rolesState().includes('EMPLOYEE'));

  login(request: LoginRequest): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.apiUrl}/login`, request, { withCredentials: true })
      .pipe(
        tap((response) => {
          this.currentUserService.clearCurrentUser();
          this.setAuthState(response);
        }),
      );
  }

  refreshToken(): Observable<AuthResponse> {
    if (!this.refreshRequest$) {
      this.refreshRequest$ = this.http
        .post<AuthResponse>(`${this.apiUrl}/refresh`, {}, { withCredentials: true })
        .pipe(
          tap((response) => this.setAuthState(response)),
          catchError((error) => {
            if (error.status === 401) {
              this.clearAuthState();
            }

            return throwError(() => error);
          }),
          finalize(() => {
            this.refreshRequest$ = undefined;
          }),
          shareReplay({ bufferSize: 1, refCount: false }),
        );
    }

    return this.refreshRequest$;
  }

  logout(): Observable<void> {
    return this.http
      .post<void>(`${this.apiUrl}/logout`, {}, { withCredentials: true })
      .pipe(tap(() => this.clearAuthState()));
  }

  clearAuthState(): void {
    this.accessTokenState.set(null);
    this.rolesState.set([]);
    this.currentUserService.clearCurrentUser();
  }

  private setAuthState(response: AuthResponse): void {
    this.accessTokenState.set(response.accessToken);
    this.rolesState.set(response.roles);
  }

  updateCurrentUserRoles(roles: UserRole[]): void {
    this.rolesState.set(roles);
  }
}
