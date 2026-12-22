import { DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';

import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { TableModule, TablePageEvent } from 'primeng/table';
import { TagModule } from 'primeng/tag';

import { AuthService } from '../../../core/auth/auth.service';
import { CurrentUserService } from '../../../core/auth/current-user.service';

import { formatDate } from '../../../shared/date.utils';
import { LocalDatePipe } from '../../../shared/local-date.pipe';

import { AllocationApiService } from '../../allocations/allocation-api.service';
import { AllocationResponse } from '../../allocations/allocation.models';

import { DashboardApiService } from '../../dashboard/dashboard-api.service';
import {
  StaffingGapResponse,
  UpcomingStaffingRiskResponse,
} from '../../dashboard/dashboard.models';

import { ProjectApiService } from '../project-api.service';
import { ProjectDetailResponse } from '../project-form/project-form.models';
import { ProjectStatus } from '../project.models';

@Component({
  selector: 'app-project-detail',
  imports: [
    LocalDatePipe,
    DecimalPipe,
    RouterLink,
    ButtonModule,
    TagModule,
    SkeletonModule,
    MessageModule,
    SelectModule,
    TableModule,
    FormsModule,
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

  // Current allocations

  readonly currentAllocations = signal<AllocationResponse[]>([]);
  readonly allocationsLoading = signal(false);
  readonly allocationsError = signal<string | null>(null);
  readonly allocationsTotal = signal(0);
  readonly allocationsPage = signal(0);
  readonly allocationsPageSize = signal(5);

  readonly allocationsPageSizeOptions = [5, 10, 20];

  // Current staffing coverage

  readonly staffingGaps = signal<StaffingGapResponse[]>([]);
  readonly staffingLoading = signal(false);
  readonly staffingError = signal<string | null>(null);

  // Upcoming staffing risks

  readonly upcomingRisks = signal<UpcomingStaffingRiskResponse[]>([]);
  readonly risksLoading = signal(false);
  readonly risksError = signal<string | null>(null);

  readonly horizonDays = signal(30);

  readonly horizonOptions = [
    { label: '30 Days', value: 30 },
    { label: '60 Days', value: 60 },
    { label: '90 Days', value: 90 },
  ];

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

    const today = formatDate(new Date());

    return (
      project.startDate <= today &&
      (project.targetEndDate === null || project.targetEndDate >= today)
    );
  });

  readonly canShowUpcomingRisks = computed(() => {
    const project = this.project();

    return (
      this.canViewStaffing() &&
      project !== null &&
      project.status !== 'COMPLETED' &&
      project.status !== 'CANCELLED'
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

            if (this.canShowUpcomingRisks()) {
              this.loadUpcomingRisks(project.id);
            }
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

  loadUpcomingRisks(projectId: number): void {
    if (!this.canShowUpcomingRisks() || this.risksLoading()) {
      return;
    }

    this.risksLoading.set(true);
    this.risksError.set(null);

    this.dashboardApi
      .getUpcomingStaffingRisks(this.horizonDays(), projectId)
      .pipe(finalize(() => this.risksLoading.set(false)))
      .subscribe({
        next: (risks) => {
          this.upcomingRisks.set(risks);
        },

        error: () => {
          this.upcomingRisks.set([]);
          this.risksError.set('Unable to load upcoming staffing risks. Please try again.');
        },
      });
  }

  onHorizonChange(value: number): void {
    const project = this.project();

    if (
      !project ||
      !this.canShowUpcomingRisks() ||
      this.risksLoading() ||
      !this.horizonOptions.some((option) => option.value === value)
    ) {
      return;
    }

    if (value === this.horizonDays()) {
      return;
    }

    this.horizonDays.set(value);
    this.loadUpcomingRisks(project.id);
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
}
