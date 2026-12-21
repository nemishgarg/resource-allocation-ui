import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  computed,
  inject,
  signal,
} from '@angular/core';

import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import {
  Subject,
  catchError,
  debounceTime,
  forkJoin,
  map,
  of,
  switchMap,
  takeUntil,
  tap,
} from 'rxjs';

import { ButtonModule } from 'primeng/button';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { TableLazyLoadEvent, TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';

import { AuthService } from '../../core/auth/auth.service';
import { EmployeeApiService } from './employee-api.service';

import {
  DesignationResponse,
  EmployeeListingFilters,
  EmployeeListingSort,
  EmployeeResponse,
  EmployeeSummaryResponse,
  EmploymentStatus,
} from './employee.models';

interface EmployeeLoadRequest {
  page: number;
  size: number;
  filters: EmployeeListingFilters;
  sorts: EmployeeListingSort[];
}

@Component({
  selector: 'app-employees',
  imports: [
    FormsModule,
    RouterLink,
    ButtonModule,
    InputTextModule,
    MessageModule,
    SelectModule,
    TableModule,
    TagModule,
    TooltipModule,
  ],
  templateUrl: './employees.html',
  styleUrl: './employees.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Employees implements OnDestroy {
  private readonly employeeApi = inject(EmployeeApiService);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);

  private readonly destroy$ = new Subject<void>();
  private readonly reload$ = new Subject<EmployeeLoadRequest>();
  private readonly textFilterChanges$ = new Subject<void>();

  readonly employees = signal<EmployeeResponse[]>([]);
  readonly loading = signal(false);
  readonly errorMessage = signal<string | null>(null);

  readonly filtersLoading = signal(false);
  readonly filterError = signal<string | null>(null);

  readonly designations = signal<DesignationResponse[]>([]);
  readonly managers = signal<EmployeeSummaryResponse[]>([]);

  readonly totalRecords = signal(0);
  readonly pageSize = signal(10);
  readonly currentPage = signal(0);

  readonly pageSizeOptions = [10, 20, 50];

  readonly filters = signal<EmployeeListingFilters>({
    search: '',
    email: '',
    designationId: null,
    employmentStatus: null,
    managerId: null,
  });

  readonly sorts = signal<EmployeeListingSort[]>([]);

  readonly statusOptions: {
    label: string;
    value: EmploymentStatus;
  }[] = [
    { label: 'Active', value: 'ACTIVE' },
    { label: 'Inactive', value: 'INACTIVE' },
  ];

  readonly hasActiveFilters = computed(() => {
    const filters = this.filters();

    return (
      filters.search.trim().length > 0 ||
      filters.email.trim().length > 0 ||
      filters.designationId !== null ||
      filters.managerId !== null ||
      filters.employmentStatus !== null
    );
  });

  readonly hasCustomSorting = computed(() => this.sorts().length > 0);

  constructor() {
    this.reload$
      .pipe(
        tap(() => {
          this.loading.set(true);
          this.errorMessage.set(null);
        }),
        switchMap((request) =>
          this.employeeApi
            .getEmployees(request.page, request.size, request.filters, request.sorts)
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
          this.errorMessage.set('Unable to load employees. Please try again.');
          return;
        }

        this.employees.set(result.response.content);
        this.totalRecords.set(result.response.totalElements);
        this.currentPage.set(result.response.number);
        this.pageSize.set(result.response.size);
      });

    this.textFilterChanges$.pipe(debounceTime(300), takeUntil(this.destroy$)).subscribe(() => {
      this.loadEmployees(0);
    });

    this.loadFilterOptions();
  }

  loadEmployees(page: number = this.currentPage(), size: number = this.pageSize()): void {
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
    this.filtersLoading.set(true);
    this.filterError.set(null);

    forkJoin({
      designations: this.employeeApi.getDesignations(),
      managers: this.employeeApi.getManagerOptions(),
    })
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: ({ designations, managers }) => {
          this.designations.set(designations);
          this.managers.set(managers);
          this.filtersLoading.set(false);
        },
        error: () => {
          this.filterError.set('Unable to load employee filter options.');
          this.filtersLoading.set(false);
        },
      });
  }

  onLazyLoad(event: TableLazyLoadEvent): void {
    const size = event.rows ?? this.pageSize();
    const page = Math.floor((event.first ?? 0) / size);

    const eventSorts: EmployeeListingSort[] = (event.multiSortMeta ?? [])
      .filter(
        (sort): sort is { field: string; order: 1 | -1 } =>
          typeof sort.field === 'string' && (sort.order === 1 || sort.order === -1),
      )
      .map((sort) => ({
        field: sort.field,
        order: sort.order,
      }));

    const sortingChanged = JSON.stringify(eventSorts) !== JSON.stringify(this.sorts());

    if (sortingChanged) {
      this.sorts.set(eventSorts);
    }

    this.loadEmployees(sortingChanged ? 0 : page, size);
  }

  updateFilter<K extends keyof EmployeeListingFilters>(
    key: K,
    value: EmployeeListingFilters[K],
  ): void {
    const currentValue = this.filters()[key];

    if (currentValue === value) {
      return;
    }

    this.filters.update((current) => ({
      ...current,
      [key]: value,
    }));

    if (key === 'search' || key === 'email') {
      this.textFilterChanges$.next();
      return;
    }

    this.loadEmployees(0);
  }

  clearFilters(): void {
    this.filters.set({
      search: '',
      email: '',
      designationId: null,
      employmentStatus: null,
      managerId: null,
    });

    this.loadEmployees(0);
  }

  resetSorting(): void {
    this.sorts.set([]);
    this.loadEmployees(0);
  }

  canManageEmployees(): boolean {
    return this.authService.isAdmin();
  }

  canViewAllocations(): boolean {
    return this.authService.isAdmin() || this.authService.isManager();
  }

  viewEmployee(employeeId: number): void {
    this.router.navigate(['/employees', employeeId]);
  }

  viewEmployeeAllocations(employeeId: number): void {
    if (!this.canViewAllocations()) {
      return;
    }

    this.router.navigate(['/allocations'], {
      queryParams: { employeeId },
    });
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

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
