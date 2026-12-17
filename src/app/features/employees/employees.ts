import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';

import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { TableModule, TablePageEvent } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';

import { AuthService } from '../../core/auth/auth.service';

import { EmployeeApiService } from './employee-api.service';

import { EmployeeResponse, EmploymentStatus } from './employee.models';

@Component({
  selector: 'app-employees',
  imports: [RouterLink, ButtonModule, MessageModule, TableModule, TagModule, TooltipModule],
  templateUrl: './employees.html',
  styleUrl: './employees.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Employees {
  private readonly employeeApi = inject(EmployeeApiService);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);

  readonly employees = signal<EmployeeResponse[]>([]);

  readonly loading = signal(false);
  readonly errorMessage = signal<string | null>(null);

  readonly totalRecords = signal(0);
  readonly pageSize = signal(10);
  readonly currentPage = signal(0);

  readonly pageSizeOptions = [10, 20, 50];

  constructor() {
    this.loadEmployees();
  }

  loadEmployees(page: number = this.currentPage(), size: number = this.pageSize()): void {
    if (this.loading()) {
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);

    this.employeeApi
      .getEmployees(page, size)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (response) => {
          this.employees.set(response.content);
          this.totalRecords.set(response.totalElements);
          this.currentPage.set(response.number);
          this.pageSize.set(response.size);
        },
        error: () => {
          this.errorMessage.set('Unable to load employees. Please try again.');
        },
      });
  }

  onPageChange(event: TablePageEvent): void {
    const size = event.rows ?? this.pageSize();
    const page = Math.floor((event.first ?? 0) / size);

    if (page === this.currentPage() && size === this.pageSize()) {
      return;
    }

    this.loadEmployees(page, size);
  }

  canManageEmployees(): boolean {
    return this.authService.isAdmin();
  }

  viewEmployee(employeeId: number): void {
    this.router.navigate(['/employees', employeeId]);
  }

  editEmployee(employeeId: number): void {
    if (!this.canManageEmployees()) {
      return;
    }

    this.router.navigate(['/employees', employeeId, 'edit']);
  }

  getStatusSeverity(status: EmploymentStatus): 'success' | 'secondary' {
    return status === 'ACTIVE' ? 'success' : 'secondary';
  }

  getStatusLabel(status: EmploymentStatus): string {
    return status.replaceAll('_', ' ');
  }

  getEmployeeName(employee: EmployeeResponse): string {
    return `${employee.firstName} ${employee.lastName}`;
  }
}
