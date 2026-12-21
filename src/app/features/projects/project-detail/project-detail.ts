import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';

import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { TableModule, TablePageEvent } from 'primeng/table';
import { TagModule } from 'primeng/tag';

import { AuthService } from '../../../core/auth/auth.service';
import { CurrentUserService } from '../../../core/auth/current-user.service';

import { AllocationApiService } from '../../allocations/allocation-api.service';
import { AllocationResponse } from '../../allocations/allocation.models';

import { DashboardApiService } from '../../dashboard/dashboard-api.service';
import { StaffingGapResponse } from '../../dashboard/dashboard.models';

import { ProjectApiService } from '../project-api.service';
import { ProjectDetailResponse } from '../project-form/project-form.models';
import { ProjectStatus } from '../project.models';

@Component({
  selector: 'app-project-detail',
  imports: [
    DatePipe,
    DecimalPipe,
    RouterLink,
    ButtonModule,
    TagModule,
    SkeletonModule,
    MessageModule,
    TableModule,
  ],
  templateUrl: './project-detail.html',
  styleUrl: './project-detail.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectDetail {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  private readonly projectApi = inject(ProjectApiService);
  private readonly allocationApi = inject(AllocationApiService);
  private readonly dashboardApi = inject(DashboardApiService);

  readonly authService = inject(AuthService);
  private readonly currentUserService = inject(CurrentUserService);

  readonly loading = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly notFound = signal(false);

  readonly project = signal<ProjectDetailResponse | null>(null);

  readonly currentAllocations = signal<AllocationResponse[]>([]);
  readonly allocationsLoading = signal(false);
  readonly allocationsError = signal<string | null>(null);
  readonly allocationsTotal = signal(0);
  readonly allocationsPage = signal(0);
  readonly allocationsPageSize = signal(10);

  readonly allocationsPageSizeOptions = [10, 20, 50];

  readonly staffingGaps = signal<StaffingGapResponse[]>([]);
  readonly staffingLoading = signal(false);
  readonly staffingError = signal<string | null>(null);

  readonly canViewStaffing = computed(
    () => this.authService.isAdmin() || this.authService.isManager(),
  );

  readonly canEdit = computed(() => {
    const project = this.project();

    if (!project) {
      return false;
    }

    if (project.status === 'COMPLETED' || project.status === 'CANCELLED') {
      return false;
    }

    if (this.authService.isAdmin()) {
      return true;
    }

    return (
      this.authService.isManager() &&
      this.currentUserService.employeeId() !== null &&
      this.currentUserService.employeeId() === project.ownerId
    );
  });

  readonly totalRequiredCapacity = computed(
    () =>
      this.project()?.requirements.reduce(
        (total, requirement) => total + requirement.requiredCapacityPercentage,
        0,
      ) ?? 0,
  );

  readonly totalRequiredFte = computed(() => this.totalRequiredCapacity() / 100);

  readonly isProjectActiveToday = computed(() => {
    const project = this.project();

    if (!project) {
      return false;
    }

    if (project.status === 'COMPLETED' || project.status === 'CANCELLED') {
      return false;
    }

    const today = this.formatDate(new Date());

    return (
      project.startDate <= today &&
      (project.targetEndDate === null || project.targetEndDate >= today)
    );
  });

  constructor() {
    const projectId = Number(this.route.snapshot.paramMap.get('projectId'));

    if (!Number.isSafeInteger(projectId) || projectId <= 0) {
      this.errorMessage.set('Invalid project ID.');
      return;
    }

    this.loadProject(projectId);
  }

  loadProject(projectId: number): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    this.notFound.set(false);

    this.projectApi
      .getProjectById(projectId)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (project) => {
          this.project.set(project);

          if (this.canViewStaffing()) {
            this.loadCurrentAllocations(project.id);
            this.loadStaffingGaps(project.id);
          }
        },

        error: (error: HttpErrorResponse) => {
          this.project.set(null);

          if (error.status === 404) {
            this.notFound.set(true);
            this.errorMessage.set('Project not found.');
            return;
          }

          this.errorMessage.set('Unable to load project details. Please try again.');
        },
      });
  }

  loadCurrentAllocations(
    projectId: number,
    page = this.allocationsPage(),
    size = this.allocationsPageSize(),
  ): void {
    if (!this.canViewStaffing() || this.allocationsLoading()) {
      return;
    }

    this.allocationsLoading.set(true);
    this.allocationsError.set(null);

    this.allocationApi
      .getAllocations(
        page,
        size,
        {
          employeeId: null,
          projectId,
          skillId: null,
          status: 'ACTIVE',
        },
        [],
      )
      .pipe(finalize(() => this.allocationsLoading.set(false)))
      .subscribe({
        next: (response) => {
          this.currentAllocations.set(response.content);
          this.allocationsTotal.set(response.totalElements);
          this.allocationsPage.set(response.number);
          this.allocationsPageSize.set(response.size);
        },

        error: () => {
          this.allocationsError.set('Unable to load current allocations. Please try again.');
        },
      });
  }

  onAllocationsPageChange(event: TablePageEvent): void {
    const project = this.project();

    if (!project) {
      return;
    }

    const size = event.rows ?? this.allocationsPageSize();
    const page = Math.floor((event.first ?? 0) / size);

    if (page === this.allocationsPage() && size === this.allocationsPageSize()) {
      return;
    }

    this.loadCurrentAllocations(project.id, page, size);
  }

  loadStaffingGaps(projectId: number): void {
    if (!this.canViewStaffing() || this.staffingLoading()) {
      return;
    }

    this.staffingLoading.set(true);
    this.staffingError.set(null);

    this.dashboardApi
      .getStaffingGaps(undefined, projectId, true)
      .pipe(finalize(() => this.staffingLoading.set(false)))
      .subscribe({
        next: (gaps) => {
          this.staffingGaps.set(gaps);
        },

        error: () => {
          this.staffingError.set('Unable to load current staffing coverage. Please try again.');
        },
      });
  }

  retry(): void {
    const projectId = Number(this.route.snapshot.paramMap.get('projectId'));

    if (Number.isSafeInteger(projectId) && projectId > 0) {
      this.loadProject(projectId);
    }
  }

  editProject(): void {
    const project = this.project();

    if (!project || !this.canEdit()) {
      return;
    }

    this.router.navigate(['/projects', project.id, 'edit']);
  }

  getStatusSeverity(status: ProjectStatus): 'info' | 'success' | 'secondary' | 'danger' {
    switch (status) {
      case 'PLANNED':
        return 'info';

      case 'ACTIVE':
        return 'success';

      case 'COMPLETED':
        return 'secondary';

      case 'CANCELLED':
        return 'danger';
    }
  }

  getStatusLabel(status: ProjectStatus): string {
    return status.replaceAll('_', ' ');
  }

  private formatDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
  }
}
