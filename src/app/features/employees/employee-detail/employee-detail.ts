import { LocalDatePipe } from '../../../shared/local-date.pipe';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';

import { AuthService } from '../../../core/auth/auth.service';
import { EmployeeApiService } from '../employee-api.service';
import { EmployeeRolesDialog } from '../employee-roles-dialog/employee-roles-dialog';
import { EmployeeResponse, EmploymentStatus } from '../employee.models';

@Component({
  selector: 'app-employee-detail',
  imports: [
    LocalDatePipe,
    RouterLink,
    ButtonModule,
    MessageModule,
    SkeletonModule,
    TagModule,
    EmployeeRolesDialog,
    ConfirmDialogModule,
  ],
  templateUrl: './employee-detail.html',
  styleUrl: './employee-detail.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmployeeDetail {
  private readonly route = inject(ActivatedRoute);
  private readonly employeeApi = inject(EmployeeApiService);

  readonly authService = inject(AuthService);

  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);

  readonly employeeId = signal<number | null>(null);
  readonly employee = signal<EmployeeResponse | null>(null);

  readonly loading = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly notFound = signal(false);

  readonly rolesDialogOpen = signal(false);
  readonly deactivating = signal(false);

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
        next: (employee) => {
          this.employee.set(employee);
        },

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

  confirmDeactivation(): void {
    const employee = this.employee();

    if (
      !employee ||
      !this.authService.isAdmin() ||
      employee.employmentStatus !== 'ACTIVE' ||
      this.deactivating()
    ) {
      return;
    }

    this.confirmationService.confirm({
      header: 'Deactivate Employee?',
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Deactivate Employee',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      rejectButtonStyleClass: 'p-button-secondary p-button-outlined',
      accept: () => this.deactivateEmployee(employee.id),
    });
  }

  private deactivateEmployee(employeeId: number): void {
    if (this.deactivating()) {
      return;
    }

    this.deactivating.set(true);

    this.employeeApi
      .deactivateEmployee(employeeId)
      .pipe(finalize(() => this.deactivating.set(false)))
      .subscribe({
        next: () => {
          this.messageService.add({
            severity: 'success',
            summary: 'Employee Deactivated',
            detail: 'Employee and linked login account were deactivated successfully.',
            life: 4000,
          });

          this.loadEmployee();
        },

        error: (error: HttpErrorResponse) => {
          const backendMessage = error.error?.message;

          this.messageService.add({
            severity: 'error',
            summary: 'Deactivation Failed',
            detail:
              typeof backendMessage === 'string' && backendMessage.trim()
                ? backendMessage
                : 'Unable to deactivate employee. Please try again.',
            life: 5000,
          });
        },
      });
  }
}
