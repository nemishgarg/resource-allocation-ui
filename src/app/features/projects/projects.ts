import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  computed,
  inject,
  signal,
} from '@angular/core';

import { LocalDatePipe } from '../../shared/local-date.pipe';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { Subject, catchError, forkJoin, map, of, switchMap, takeUntil, tap, timer } from 'rxjs';

import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { TableLazyLoadEvent, TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';

import { AuthService } from '../../core/auth/auth.service';
import { CurrentUserService } from '../../core/auth/current-user.service';

import { EmployeeSummaryResponse } from '../employees/employee.models';

import { ProjectApiService } from './project-api.service';

import {
  ProjectListResponse,
  ProjectListingFilters,
  ProjectListingSort,
  ProjectStatus,
} from './project.models';

interface ProjectLoadRequest {
  page: number;
  size: number;
  filters: ProjectListingFilters;
  sorts: ProjectListingSort[];
}

@Component({
  selector: 'app-projects',
  imports: [
    FormsModule,
    RouterLink,
    ButtonModule,
    InputTextModule,
    SelectModule,
    TableModule,
    TagModule,
    MessageModule,
    TooltipModule,
    LocalDatePipe,
  ],
  templateUrl: './projects.html',
  styleUrl: './projects.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Projects implements OnDestroy {
  private readonly projectApi = inject(ProjectApiService);
  private readonly router = inject(Router);

  readonly authService = inject(AuthService);
  private readonly currentUserService = inject(CurrentUserService);

  private readonly destroy$ = new Subject<void>();
  private readonly reload$ = new Subject<ProjectLoadRequest>();
  private readonly filterChanges$ = new Subject<boolean>();

  readonly projects = signal<ProjectListResponse[]>([]);

  readonly loading = signal(false);
  readonly errorMessage = signal<string | null>(null);

  readonly filtersLoading = signal(false);
  readonly filterError = signal<string | null>(null);

  readonly owners = signal<EmployeeSummaryResponse[]>([]);

  readonly totalRecords = signal(0);
  readonly pageSize = signal(10);
  readonly currentPage = signal(0);

  readonly pageSizeOptions = [10, 20, 50];

  readonly filters = signal<ProjectListingFilters>({
    search: '',
    ownerId: null,
    status: null,
  });

  readonly sorts = signal<ProjectListingSort[]>([]);

  readonly statusOptions: {
    label: string;
    value: ProjectStatus;
  }[] = [
    { label: 'Planned', value: 'PLANNED' },
    { label: 'Active', value: 'ACTIVE' },
    { label: 'Completed', value: 'COMPLETED' },
    { label: 'Cancelled', value: 'CANCELLED' },
  ];

  readonly hasActiveFilters = computed(() => {
    const filters = this.filters();

    return filters.search.trim().length > 0 || filters.ownerId !== null || filters.status !== null;
  });

  readonly hasCustomSorting = computed(() => this.sorts().length > 0);

  constructor() {
    this.setupLoading();
    this.setupFilterChanges();
    this.loadFilterOptions();
  }

  private setupLoading(): void {
    this.reload$
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.errorMessage.set(null);
        }),
        switchMap((request) =>
          this.projectApi
            .getProjects(request.page, request.size, request.filters, request.sorts)
            .pipe(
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
            ),
        ),
        takeUntil(this.destroy$),
      )
      .subscribe((result) => {
        this.loading.set(false);

        if (result.failed || !result.response) {
          this.errorMessage.set('Unable to load projects. Please try again.');
          return;
        }

        this.projects.set(result.response.content);
        this.totalRecords.set(result.response.totalElements);
        this.currentPage.set(result.response.number);
        this.pageSize.set(result.response.size);
      });
  }

  private setupFilterChanges(): void {
    this.filterChanges$
      .pipe(
        switchMap((debounced) => (debounced ? timer(300) : of(0))),
        takeUntil(this.destroy$),
      )
      .subscribe(() => {
        this.loadProjects(0);
      });
  }

  loadProjects(page: number = this.currentPage(), size: number = this.pageSize()): void {
    this.currentPage.set(page);
    this.pageSize.set(size);

    this.reload$.next({
      page,
      size,
      filters: { ...this.filters() },
      sorts: [...this.sorts()],
    });
  }

  loadFilterOptions(): void {
    if (this.filtersLoading()) {
      return;
    }

    this.filtersLoading.set(true);
    this.filterError.set(null);

    forkJoin({
      owners: this.projectApi.getOwnerFilterOptions(),
    })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: ({ owners }) => {
          this.owners.set(owners);
          this.filtersLoading.set(false);
        },

        error: () => {
          this.filterError.set('Unable to load project filter options.');
          this.filtersLoading.set(false);
        },
      });
  }

  onLazyLoad(event: TableLazyLoadEvent): void {
    const size = event.rows ?? this.pageSize();
    const page = Math.floor((event.first ?? 0) / size);

    const eventSorts: ProjectListingSort[] = (event.multiSortMeta ?? [])
      .filter(
        (
          sort,
        ): sort is {
          field: string;
          order: 1 | -1;
        } => typeof sort.field === 'string' && (sort.order === 1 || sort.order === -1),
      )
      .map((sort) => ({
        field: sort.field,
        order: sort.order,
      }));

    const sortingChanged = JSON.stringify(eventSorts) !== JSON.stringify(this.sorts());

    if (sortingChanged) {
      this.sorts.set(eventSorts);
    }

    this.loadProjects(sortingChanged ? 0 : page, size);
  }

  updateFilter<K extends keyof ProjectListingFilters>(
    key: K,
    value: ProjectListingFilters[K],
  ): void {
    if (this.filters()[key] === value) {
      return;
    }

    this.filters.update((current) => ({
      ...current,
      [key]: value,
    }));

    this.filterChanges$.next(key === 'search');
  }

  clearFilters(): void {
    if (!this.hasActiveFilters()) {
      return;
    }

    this.filters.set({
      search: '',
      ownerId: null,
      status: null,
    });

    this.filterChanges$.next(false);
  }

  resetSorting(): void {
    if (!this.hasCustomSorting()) {
      return;
    }

    this.sorts.set([]);
    this.filterChanges$.next(false);
  }

  canCreateProject(): boolean {
    return this.authService.isAdmin() || this.authService.isManager();
  }

  canViewAllocations(): boolean {
    return this.authService.isAdmin() || this.authService.isManager();
  }

  canEditProject(project: ProjectListResponse): boolean {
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
  }

  viewProject(projectId: number): void {
    this.router.navigate(['/projects', projectId]);
  }

  editProject(projectId: number): void {
    const project = this.projects().find((item) => item.id === projectId);

    if (!project || !this.canEditProject(project)) {
      return;
    }

    this.router.navigate(['/projects', projectId, 'edit']);
  }

  viewProjectAllocations(projectId: number): void {
    if (!this.canViewAllocations()) {
      return;
    }

    this.router.navigate(['/allocations'], {
      queryParams: { projectId },
    });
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

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
