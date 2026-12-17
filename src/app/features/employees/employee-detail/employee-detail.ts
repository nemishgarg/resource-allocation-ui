import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';

import { AuthService } from '../../../core/auth/auth.service';
import { EmployeeApiService } from '../employee-api.service';
import { EmployeeResponse, EmploymentStatus } from '../employee.models';
import { EmployeeRolesDialog } from '../employee-roles-dialog/employee-roles-dialog';

@Component({
  selector: 'app-employee-detail',
  imports: [
    DatePipe,
    RouterLink,
    ButtonModule,
    MessageModule,
    SkeletonModule,
    TagModule,
    EmployeeRolesDialog,
  ],
  templateUrl: './employee-detail.html',
  styleUrl: './employee-detail.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmployeeDetail {
  private readonly route = inject(ActivatedRoute);
  private readonly employeeApi = inject(EmployeeApiService);
  readonly authService = inject(AuthService);

  readonly employeeId = signal<number | null>(null);
  readonly employee = signal<EmployeeResponse | null>(null);
  readonly loading = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly notFound = signal(false);
  readonly rolesDialogOpen = signal(false);

  readonly fullName = computed(() => {
    const employee = this.employee();
    return employee ? `${employee.firstName} ${employee.lastName}` : '';
  });

  constructor() {
    const id = Number(this.route.snapshot.paramMap.get('employeeId'));

    if (!Number.isSafeInteger(id) || id <= 0) {
      this.errorMessage.set('Invalid employee ID.');
      return;
    }

    this.employeeId.set(id);
    this.loadEmployee();
  }

  loadEmployee(): void {
    const id = this.employeeId();

    if (id === null || this.loading()) {
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);
    this.notFound.set(false);

    this.employeeApi
      .getEmployeeById(id)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (employee) => this.employee.set(employee),
        error: (error: HttpErrorResponse) => {
          this.employee.set(null);

          if (error.status === 404) {
            this.notFound.set(true);
            this.errorMessage.set('Employee not found.');
            return;
          }

          this.errorMessage.set('Unable to load employee details. Please try again.');
        },
      });
  }

  getStatusSeverity(status: EmploymentStatus): 'success' | 'secondary' {
    return status === 'ACTIVE' ? 'success' : 'secondary';
  }

  getStatusLabel(status: EmploymentStatus): string {
    return status.replaceAll('_', ' ');
  }
}
