import { DecimalPipe } from '@angular/common';

import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';

import { Subject, catchError, forkJoin, map, of, switchMap } from 'rxjs';

import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';

import { formatDate } from '../../shared/date.utils';
import { LocalDatePipe } from '../../shared/local-date.pipe';

import { DashboardApiService } from './dashboard-api.service';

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

interface DashboardSnapshot {
  overview: DashboardOverviewResponse;
  gaps: StaffingGapResponse[];
  projects: ProjectStaffingStatusResponse[];
}

@Component({
  selector: 'app-dashboard',
  imports: [
    FormsModule,
    RouterLink,
    LocalDatePipe,
    DecimalPipe,
    ButtonModule,
    DatePickerModule,
    MessageModule,
    SelectModule,
    SkeletonModule,
    TableModule,
    TagModule,
  ],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dashboard {
  private readonly dashboardApi = inject(DashboardApiService);
  private readonly destroyRef = inject(DestroyRef);

  private readonly snapshotRequests$ = new Subject<string>();
  private readonly riskRequests$ = new Subject<number>();

  readonly loading = signal(false);
  readonly risksLoading = signal(false);

  readonly errorMessage = signal<string | null>(null);
  readonly risksError = signal<string | null>(null);

  readonly evaluationDate = signal<Date>(new Date());
  readonly horizonDays = signal(30);

  readonly overview = signal<DashboardOverviewResponse | null>(null);

  readonly projectStatuses = signal<ProjectStaffingStatusResponse[]>([]);
  readonly staffingGaps = signal<StaffingGapResponse[]>([]);
  readonly upcomingRisks = signal<UpcomingStaffingRiskResponse[]>([]);

  readonly horizonOptions: RiskHorizonOption[] = [
    { label: '30 Days', value: 30 },
    { label: '60 Days', value: 60 },
    { label: '90 Days', value: 90 },
  ];

  readonly projectPreviewLimit = 6;

  readonly availableFte = computed(() => {
    const capacity = this.overview()?.totalAvailableCapacity ?? 0;

    return capacity / 100;
  });

  readonly prioritizedProjects = computed(() => {
    const priority: Record<StaffingStatus, number> = {
      UNDERSTAFFED: 0,
      OVERSTAFFED: 1,
      FULLY_STAFFED: 2,
    };

    return [...this.projectStatuses()].sort((first, second) => {
      const priorityDifference = priority[first.staffingStatus] - priority[second.staffingStatus];

      if (priorityDifference !== 0) {
        return priorityDifference;
      }

      return first.projectName.localeCompare(second.projectName);
    });
  });

  readonly displayedProjects = computed(() =>
    this.prioritizedProjects().slice(0, this.projectPreviewLimit),
  );

  readonly remainingProjectCount = computed(() =>
    Math.max(0, this.projectStatuses().length - this.displayedProjects().length),
  );

  readonly positiveStaffingGaps = computed(() =>
    this.staffingGaps().filter((gap) => gap.gapCapacity > 0),
  );

  readonly snapshotDateLabel = computed(() =>
    new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(this.evaluationDate()),
  );

  constructor() {
    this.setupSnapshotLoading();
    this.setupRiskLoading();

    this.loadDashboard();
  }

  private setupSnapshotLoading(): void {
    this.snapshotRequests$
      .pipe(
        switchMap((date) => {
          this.loading.set(true);
          this.errorMessage.set(null);

          return forkJoin({
            overview: this.dashboardApi.getOverview(date),
            gaps: this.dashboardApi.getStaffingGaps(date),
            projects: this.dashboardApi.getProjectStatus(date),
          }).pipe(
            map((response) => ({
              response,
              failed: false as const,
            })),
            catchError(() =>
              of({
                response: null,
                failed: true as const,
              }),
            ),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((result) => {
        this.loading.set(false);

        if (result.failed || !result.response) {
          this.errorMessage.set('Unable to load capacity snapshot data. Please try again.');

          return;
        }

        this.applySnapshot(result.response);
      });
  }

  private setupRiskLoading(): void {
    this.riskRequests$
      .pipe(
        switchMap((days) => {
          this.risksLoading.set(true);
          this.risksError.set(null);

          return this.dashboardApi.getUpcomingStaffingRisks(days).pipe(
            map((risks) => ({
              risks,
              failed: false as const,
            })),
            catchError(() =>
              of({
                risks: [] as UpcomingStaffingRiskResponse[],
                failed: true as const,
              }),
            ),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((result) => {
        this.risksLoading.set(false);

        if (result.failed) {
          this.risksError.set('Unable to load upcoming staffing risks. Please try again.');

          return;
        }

        this.upcomingRisks.set(result.risks);
      });
  }

  private applySnapshot(snapshot: DashboardSnapshot): void {
    this.overview.set(snapshot.overview);
    this.staffingGaps.set(snapshot.gaps);
    this.projectStatuses.set(snapshot.projects);
  }

  loadDashboard(): void {
    this.snapshotRequests$.next(formatDate(this.evaluationDate()));

    this.loadUpcomingRisks();
  }

  onDateChange(date: Date | null): void {
    if (!date || Number.isNaN(date.getTime())) {
      return;
    }

    const previousDate = formatDate(this.evaluationDate());
    const selectedDate = formatDate(date);

    if (previousDate === selectedDate) {
      return;
    }

    this.evaluationDate.set(date);

    this.loadSnapshot();
  }

  loadSnapshot(): void {
    this.snapshotRequests$.next(formatDate(this.evaluationDate()));
  }

  onHorizonChange(days: number): void {
    if (!Number.isInteger(days) || days < 1 || days > 365 || days === this.horizonDays()) {
      return;
    }

    this.horizonDays.set(days);

    this.loadUpcomingRisks();
  }

  loadUpcomingRisks(): void {
    this.riskRequests$.next(this.horizonDays());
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
}
