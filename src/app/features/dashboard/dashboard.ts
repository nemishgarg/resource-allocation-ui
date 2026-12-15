import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { DatePipe, DecimalPipe } from '@angular/common';
import { finalize, forkJoin } from 'rxjs';

import { ButtonModule } from 'primeng/button';
import { CardModule } from 'primeng/card';
import { DatePickerModule } from 'primeng/datepicker';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';

import { DashboardApiService } from './dashboard-api.service';

import { FormsModule } from '@angular/forms';
import {
  DashboardOverviewResponse,
  ProjectStaffingStatusResponse,
  StaffingGapResponse,
  StaffingStatus,
  UpcomingStaffingRiskResponse,
} from './dashboard.models';

interface RiskHorizonOption {
  label: string;
  value: number;
}

@Component({
  selector: 'app-dashboard',
  imports: [
    DatePipe,
    DecimalPipe,
    CardModule,
    TableModule,
    TagModule,
    ButtonModule,
    DatePickerModule,
    SelectModule,
    SkeletonModule,
    MessageModule,
    FormsModule,
  ],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dashboard {
  private readonly dashboardApi = inject(DashboardApiService);

  readonly loading = signal(false);
  readonly errorMessage = signal<string | null>(null);

  readonly evaluationDate = signal<Date>(new Date());
  readonly horizonDays = signal(90);
  readonly risksLoading = signal(false);

  readonly overview = signal<DashboardOverviewResponse | null>(null);
  readonly projectStatuses = signal<ProjectStaffingStatusResponse[]>([]);
  readonly staffingGaps = signal<StaffingGapResponse[]>([]);
  readonly upcomingRisks = signal<UpcomingStaffingRiskResponse[]>([]);

  readonly horizonOptions: RiskHorizonOption[] = [
    { label: '30 Days', value: 30 },
    { label: '60 Days', value: 60 },
    { label: '90 Days', value: 90 },
  ];

  readonly availableFte = computed(() => {
    const capacity = this.overview()?.totalAvailableCapacity ?? 0;
    return capacity / 100;
  });

  constructor() {
    this.loadDashboard();
  }

  loadDashboard(): void {
    const date = this.formatDate(this.evaluationDate());

    this.loading.set(true);
    this.errorMessage.set(null);

    forkJoin({
      overview: this.dashboardApi.getOverview(date),
      gaps: this.dashboardApi.getStaffingGaps(date),
      projects: this.dashboardApi.getProjectStatus(date),
      risks: this.dashboardApi.getUpcomingStaffingRisks(this.horizonDays()),
    })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (result) => {
          this.overview.set(result.overview);
          this.staffingGaps.set(result.gaps);
          this.projectStatuses.set(result.projects);
          this.upcomingRisks.set(result.risks);
        },
        error: () => {
          this.errorMessage.set('Unable to load dashboard data. Please try again.');
        },
      });
  }

  onDateChange(date: Date | null): void {
    if (!date) {
      return;
    }

    this.evaluationDate.set(date);
    this.loadDashboard();
  }

  onHorizonChange(days: number): void {
    if (days === this.horizonDays()) {
      return;
    }

    this.horizonDays.set(days);
    this.loadUpcomingRisks();
  }

  loadUpcomingRisks(): void {
    this.risksLoading.set(true);

    this.dashboardApi
      .getUpcomingStaffingRisks(this.horizonDays())
      .pipe(finalize(() => this.risksLoading.set(false)))
      .subscribe({
        next: (risks) => {
          this.upcomingRisks.set(risks);
        },
        error: () => {
          this.errorMessage.set('Unable to load upcoming staffing risks.');
        },
      });
  }

  getStaffingSeverity(status: StaffingStatus): 'success' | 'warn' | 'danger' {
    switch (status) {
      case 'FULLY_STAFFED':
        return 'success';

      case 'OVERSTAFFED':
        return 'warn';

      case 'UNDERSTAFFED':
        return 'danger';
    }
  }

  getStaffingLabel(status: StaffingStatus): string {
    return status.replaceAll('_', ' ');
  }

  private formatDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
  }
}
