import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { Subject, catchError, finalize, forkJoin, of, switchMap, tap } from 'rxjs';

import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { Table, TableLazyLoadEvent, TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';

import { AllocationApiService } from './allocation-api.service';

import {
  AllocationFilters,
  AllocationResponse,
  AllocationSort,
  AllocationStatusFilter,
} from './allocation.models';

import type { EmployeeSummaryResponse, SkillResponse } from '../employees/employee.models';

import type { ProjectSummaryResponse } from '../projects/project.models';

interface StatusOption {
  label: string;
  value: AllocationStatusFilter;
}

@Component({
  selector: 'app-allocations',
  imports: [
    DatePipe,
    FormsModule,
    ButtonModule,
    MessageModule,
    SelectModule,
    TableModule,
    TagModule,
    TooltipModule,
    RouterLink,
  ],
  templateUrl: './allocations.html',
  styleUrl: './allocations.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Allocations {
  private readonly allocationApi = inject(AllocationApiService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);

  private readonly table = viewChild<Table>('allocationTable');
  private readonly reload$ = new Subject<void>();

  private initialized = false;

  readonly allocations = signal<AllocationResponse[]>([]);
  readonly loading = signal(false);
  readonly filtersLoading = signal(false);

  readonly errorMessage = signal<string | null>(null);
  readonly filterError = signal<string | null>(null);

  readonly employees = signal<EmployeeSummaryResponse[]>([]);
  readonly projects = signal<ProjectSummaryResponse[]>([]);
  readonly skills = signal<SkillResponse[]>([]);

  readonly filters = signal<AllocationFilters>({
    employeeId: null,
    projectId: null,
    skillId: null,
    status: null,
  });

  readonly sorts = signal<AllocationSort[]>([]);

  readonly totalRecords = signal(0);
  readonly pageSize = signal(10);
  readonly currentPage = signal(0);

  readonly pageSizeOptions = [10, 20, 50];

  readonly statusOptions: StatusOption[] = [
    { label: 'Active', value: 'ACTIVE' },
    { label: 'Upcoming', value: 'UPCOMING' },
    { label: 'Completed', value: 'COMPLETED' },
  ];

  readonly hasActiveFilters = computed(() =>
    Object.values(this.filters()).some((value) => value !== null),
  );

  readonly hasCustomSorting = computed(() => this.sorts().length > 0);

  constructor() {
    this.setupAllocationLoading();
    this.loadFilterOptions();
  }

  private setupAllocationLoading(): void {
    this.reload$
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.errorMessage.set(null);
        }),
        switchMap(() =>
          this.allocationApi
            .getAllocations(this.currentPage(), this.pageSize(), this.filters(), this.sorts())
            .pipe(
              catchError((error: HttpErrorResponse) => {
                this.errorMessage.set(
                  error.status === 0
                    ? 'Unable to connect to the server.'
                    : 'Unable to load allocations. Please try again.',
                );

                return of(null);
              }),
            ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((response) => {
        this.loading.set(false);

        if (response === null) {
          this.allocations.set([]);
          this.totalRecords.set(0);
          return;
        }

        this.allocations.set(response.content);
        this.totalRecords.set(response.totalElements);
      });
  }

  loadAllocations(): void {
    this.reload$.next();
  }

  loadFilterOptions(): void {
    this.filtersLoading.set(true);
    this.filterError.set(null);

    forkJoin({
      employees: this.allocationApi.getEmployees(),
      projects: this.allocationApi.getProjects(),
      skills: this.allocationApi.getSkills(),
    })
      .pipe(
        finalize(() => this.filtersLoading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ employees, projects, skills }) => {
          this.employees.set(employees);
          this.projects.set(projects);
          this.skills.set(skills);
        },
        error: () => {
          this.filterError.set('Unable to load filter options. Please try again.');
        },
      });
  }

  onLazyLoad(event: TableLazyLoadEvent): void {
    const size = event.rows ?? this.pageSize();

    if (size <= 0) {
      return;
    }

    const page = Math.floor((event.first ?? 0) / size);

    const nextSorts: AllocationSort[] = event.multiSortMeta?.length
      ? event.multiSortMeta.map((sort) => ({
          field: sort.field,
          order: sort.order === -1 ? -1 : 1,
        }))
      : event.sortField && event.sortOrder
        ? [
            {
              field: String(event.sortField),
              order: event.sortOrder === -1 ? -1 : 1,
            },
          ]
        : [];

    const paginationChanged = page !== this.currentPage() || size !== this.pageSize();

    const sortingChanged = !this.areSortsEqual(this.sorts(), nextSorts);

    if (this.initialized && !paginationChanged && !sortingChanged) {
      return;
    }

    this.initialized = true;

    this.pageSize.set(size);
    this.currentPage.set(page);

    if (sortingChanged) {
      this.sorts.set(nextSorts);
    }

    this.loadAllocations();
  }

  updateFilter<K extends keyof AllocationFilters>(key: K, value: AllocationFilters[K]): void {
    if (this.filters()[key] === value) {
      return;
    }

    this.filters.update((current) => ({
      ...current,
      [key]: value,
    }));

    this.resetPagination();
    this.loadAllocations();
  }

  clearFilters(): void {
    if (!this.hasActiveFilters()) {
      return;
    }

    this.filters.set({
      employeeId: null,
      projectId: null,
      skillId: null,
      status: null,
    });

    this.resetPagination();
    this.loadAllocations();
  }

  editAllocation(allocationId: number): void {
    this.router.navigate(['/allocations', allocationId, 'edit']);
  }

  resetSorting(): void {
    if (!this.hasCustomSorting()) {
      return;
    }

    const table = this.table();

    if (table) {
      table.multiSortMeta = [];
      table.sortField = undefined;
      table.sortOrder = 1;

      // Notify PrimeNG's sort icons that sorting has changed.
      table.tableService.onSort(null);
    }

    this.sorts.set([]);
    this.resetPagination();
    this.loadAllocations();
  }

  private resetPagination(): void {
    this.currentPage.set(0);

    const table = this.table();

    if (table) {
      table.first = 0;
    }
  }

  private areSortsEqual(current: AllocationSort[], next: AllocationSort[]): boolean {
    return (
      current.length === next.length &&
      current.every(
        (sort, index) => sort.field === next[index].field && sort.order === next[index].order,
      )
    );
  }

  getAllocationStatus(allocation: AllocationResponse): AllocationStatusFilter {
    const today = this.formatDate(new Date());

    if (allocation.startDate > today) {
      return 'UPCOMING';
    }

    if (allocation.endDate !== null && allocation.endDate < today) {
      return 'COMPLETED';
    }

    return 'ACTIVE';
  }

  getStatusSeverity(status: AllocationStatusFilter): 'success' | 'info' | 'secondary' {
    switch (status) {
      case 'ACTIVE':
        return 'success';

      case 'UPCOMING':
        return 'info';

      case 'COMPLETED':
        return 'secondary';
    }
  }

  private formatDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
  }

  viewAllocation(allocationId: number): void {
    this.router.navigate(['/allocations', allocationId]);
  }
}
