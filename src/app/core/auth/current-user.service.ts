import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';

import { environment } from '../../../enviroments/environment';
import { CurrentUserResponse } from './current-user.models';

@Injectable({
  providedIn: 'root',
})
export class CurrentUserService {
  private readonly http = inject(HttpClient);

  private readonly apiUrl = `${environment.apiUrl}/auth`;

  private readonly currentUserState = signal<CurrentUserResponse | null>(null);

  readonly currentUser = this.currentUserState.asReadonly();

  readonly employeeId = computed(() => this.currentUserState()?.employeeId ?? null);
  readonly fullName = computed(() => this.currentUserState()?.fullName ?? null);
  readonly email = computed(() => this.currentUserState()?.email ?? null);
  readonly isLoaded = computed(() => this.currentUserState() !== null);

  loadCurrentUser(): Observable<CurrentUserResponse> {
    return this.http.get<CurrentUserResponse>(`${this.apiUrl}/me`).pipe(
      tap((user) => {
        this.currentUserState.set(user);
      }),
    );
  }

  clearCurrentUser(): void {
    this.currentUserState.set(null);
  }
}
