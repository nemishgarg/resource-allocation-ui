import { HttpErrorResponse } from '@angular/common/http';
import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import { catchError, distinctUntilChanged, finalize, forkJoin, of, switchMap } from 'rxjs';

import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { DialogModule } from 'primeng/dialog';
import { InputNumberModule } from 'primeng/inputnumber';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';

import { AuthService } from '../../../core/auth/auth.service';
import { CurrentUserService } from '../../../core/auth/current-user.service';

import { EmployeeApiService } from '../../employees/employee-api.service';
import type { EmployeeResponse, EmployeeSummaryResponse } from '../../employees/employee.models';

import { ProjectApiService } from '../../projects/project-api.service';
import type {
  ProjectDetailResponse,
  SkillResponse,
} from '../../projects/project-form/project-form.models';
import type { ProjectSummaryResponse } from '../../projects/project.models';

import { AllocationApiService } from '../allocation-api.service';
import {
  AllocationResponse,
  CreateAllocationRequest,
  UpdateAllocationRequest,
} from '../allocation.models';

function wholeNumberValidator(control: AbstractControl): ValidationErrors | null {
  const value = control.value;

  if (value === null || value === undefined || value === '') {
    return null;
  }

  return Number.isInteger(value) ? null : { wholeNumber: true };
}

function dateRangeValidator(control: AbstractControl): ValidationErrors | null {
  const startDate = control.get('startDate')?.value as Date | null;
  const endDate = control.get('endDate')?.value as Date | null;

  if (startDate && endDate && endDate < startDate) {
    return { invalidDateRange: true };
  }

  return null;
}

interface EditableAllocationValues {
  skillId: number | null;
  allocationPercentage: number | null;
  startDate: string | null;
  endDate: string | null;
}

interface ReviewField {
  label: string;
  previous: string;
  proposed: string;
  changed: boolean;
}

@Component({
  selector: 'app-allocation-form',
  imports: [
    RouterLink,
    ReactiveFormsModule,
    DatePipe,
    DecimalPipe,
    ButtonModule,
    DatePickerModule,
    DialogModule,
    InputNumberModule,
    MessageModule,
    SelectModule,
    SkeletonModule,
    TableModule,
    TagModule,
  ],
  templateUrl: './allocation-form.html',
  styleUrl: './allocation-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AllocationForm {
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly elementRef = inject(ElementRef<HTMLElement>);

  private readonly allocationApi = inject(AllocationApiService);
  private readonly employeeApi = inject(EmployeeApiService);
  private readonly projectApi = inject(ProjectApiService);

  private readonly authService = inject(AuthService);
  private readonly currentUserService = inject(CurrentUserService);
  private readonly messageService = inject(MessageService);

  readonly allocationId = signal<number | null>(null);
  readonly allocation = signal<AllocationResponse | null>(null);

  readonly loading = signal(false);
  readonly submitting = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly selectionError = signal<string | null>(null);

  readonly employees = signal<EmployeeSummaryResponse[]>([]);
  readonly projects = signal<ProjectSummaryResponse[]>([]);

  readonly selectedEmployee = signal<EmployeeResponse | null>(null);
  readonly selectedProject = signal<ProjectDetailResponse | null>(null);

  readonly employeeDetailsLoading = signal(false);
  readonly projectDetailsLoading = signal(false);

  readonly reviewDialogVisible = signal(false);
  readonly reviewFields = signal<ReviewField[]>([]);

  private readonly pendingUpdate = signal<UpdateAllocationRequest | null>(null);

  readonly isEditMode = computed(() => this.allocationId() !== null);

  readonly isTerminalProject = computed(() => {
    const status = this.selectedProject()?.status;
    return status === 'COMPLETED' || status === 'CANCELLED';
  });

  readonly canManageProject = computed(() => {
    const project = this.selectedProject();

    if (!project) {
      return false;
    }

    if (this.authService.isAdmin()) {
      return true;
    }

    return this.authService.isManager() && this.currentUserService.employeeId() === project.ownerId;
  });

  readonly eligibleSkills = computed<SkillResponse[]>(() => {
    const employee = this.selectedEmployee();
    const project = this.selectedProject();

    if (!employee || !project) {
      return [];
    }

    const employeeSkillIds = new Set(employee.skills.map((skill) => skill.id));

    return project.requirements
      .filter((requirement) => employeeSkillIds.has(requirement.skillId))
      .map((requirement) => ({
        id: requirement.skillId,
        name: requirement.skillName,
      }));
  });

  readonly projectStartDate = computed(() => {
    const startDate = this.selectedProject()?.startDate;
    return startDate ? this.parseDate(startDate) : undefined;
  });

  readonly projectEndDate = computed(() => {
    const endDate = this.selectedProject()?.targetEndDate;
    return endDate ? this.parseDate(endDate) : undefined;
  });

  readonly cancelRoute = computed(() => {
    const id = this.allocationId();

    return id === null ? ['/allocations'] : ['/allocations', id];
  });

  readonly form = this.fb.group(
    {
      employeeId: [null as number | null, Validators.required],
      projectId: [null as number | null, Validators.required],
      skillId: [null as number | null, Validators.required],

      allocationPercentage: [
        100 as number | null,
        [Validators.required, Validators.min(1), Validators.max(100), wholeNumberValidator],
      ],

      startDate: [null as Date | null, Validators.required],
      endDate: [null as Date | null],
    },
    { validators: dateRangeValidator },
  );

  private readonly currentEditableValues = signal<EditableAllocationValues>(
    this.getEditableValues(),
  );

  readonly hasChanges = computed(() => {
    const allocation = this.allocation();

    if (!this.isEditMode()) {
      return true;
    }

    if (!allocation) {
      return false;
    }

    const current = this.currentEditableValues();

    return (
      current.skillId !== allocation.skill.id ||
      current.allocationPercentage !== allocation.allocationPercentage ||
      current.startDate !== allocation.startDate ||
      current.endDate !== allocation.endDate
    );
  });

  constructor() {
    const idParam = this.route.snapshot.paramMap.get('allocationId');

    if (idParam !== null) {
      const id = Number(idParam);

      if (!Number.isSafeInteger(id) || id <= 0) {
        this.errorMessage.set('Invalid allocation ID.');
        return;
      }

      this.allocationId.set(id);
    }

    this.setupChangeTracking();
    this.setupSelectionListeners();
    this.loadFormData();
  }

  private setupChangeTracking(): void {
    this.form.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.refreshChangeTracking());
  }

  private refreshChangeTracking(): void {
    this.currentEditableValues.set(this.getEditableValues());
  }

  private getEditableValues(): EditableAllocationValues {
    const value = this.form.getRawValue();

    return {
      skillId: value.skillId,
      allocationPercentage: value.allocationPercentage,
      startDate: value.startDate ? this.formatDate(value.startDate) : null,
      endDate: value.endDate ? this.formatDate(value.endDate) : null,
    };
  }

  private setupSelectionListeners(): void {
    this.form.controls.employeeId.valueChanges
      .pipe(
        distinctUntilChanged(),
        switchMap((employeeId) => {
          this.selectedEmployee.set(null);
          this.employeeDetailsLoading.set(employeeId !== null);
          this.selectionError.set(null);
          this.refreshEligibleSkill();

          if (employeeId === null) {
            return of(null);
          }

          return this.employeeApi.getEmployeeById(employeeId).pipe(
            catchError(() => {
              this.selectionError.set(
                'Unable to load employee skills. Please select the employee again.',
              );
              return of(null);
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((employee) => {
        this.selectedEmployee.set(employee);
        this.employeeDetailsLoading.set(false);
        this.refreshEligibleSkill();
      });

    this.form.controls.projectId.valueChanges
      .pipe(
        distinctUntilChanged(),
        switchMap((projectId) => {
          this.selectedProject.set(null);
          this.projectDetailsLoading.set(projectId !== null);
          this.selectionError.set(null);
          this.refreshEligibleSkill();

          if (projectId === null) {
            return of(null);
          }

          return this.projectApi.getProjectById(projectId).pipe(
            catchError(() => {
              this.selectionError.set(
                'Unable to load project information. Please select the project again.',
              );
              return of(null);
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((project) => {
        this.selectedProject.set(project);
        this.projectDetailsLoading.set(false);
        this.updateEndDateRequirement();
        this.refreshEligibleSkill();
      });
  }

  private loadFormData(): void {
    if (this.loading() || this.submitting()) {
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);

    const allocationId = this.allocationId();

    if (allocationId === null) {
      forkJoin({
        employees: this.allocationApi.getEmployees(false),
        projects: this.allocationApi.getProjects(true),
      })
        .pipe(
          finalize(() => this.loading.set(false)),
          takeUntilDestroyed(this.destroyRef),
        )
        .subscribe({
          next: ({ employees, projects }) => {
            this.employees.set(employees);
            this.projects.set(projects);
          },
          error: () => {
            this.errorMessage.set('Unable to load allocation form data. Please try again.');
          },
        });

      return;
    }

    this.allocationApi
      .getAllocationById(allocationId)
      .pipe(
        switchMap((allocation) =>
          forkJoin({
            allocation: of(allocation),
            employee: this.employeeApi.getEmployeeById(allocation.employee.id),
            project: this.projectApi.getProjectById(allocation.project.id),
          }),
        ),
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: ({ allocation, employee, project }) => {
          this.allocation.set(allocation);
          this.selectedEmployee.set(employee);
          this.selectedProject.set(project);

          this.employees.set([allocation.employee]);
          this.projects.set([allocation.project]);

          this.form.patchValue(
            {
              employeeId: allocation.employee.id,
              projectId: allocation.project.id,
              skillId: allocation.skill.id,
              allocationPercentage: allocation.allocationPercentage,
              startDate: this.parseDate(allocation.startDate),
              endDate: allocation.endDate ? this.parseDate(allocation.endDate) : null,
            },
            { emitEvent: false },
          );

          this.form.controls.employeeId.disable({
            emitEvent: false,
          });

          this.form.controls.projectId.disable({
            emitEvent: false,
          });

          this.updateEndDateRequirement();
          this.refreshChangeTracking();

          if (this.isTerminalProject()) {
            this.errorMessage.set(
              'Allocations for completed or cancelled projects cannot be modified.',
            );
          } else if (!this.canManageProject()) {
            this.errorMessage.set('You do not have permission to edit this allocation.');
          } else if (employee.employmentStatus !== 'ACTIVE') {
            this.errorMessage.set(
              'Allocations belonging to inactive employees cannot be modified.',
            );
          }
        },
        error: (error: HttpErrorResponse) => {
          this.errorMessage.set(
            error.status === 404
              ? 'Allocation not found.'
              : 'Unable to load allocation details. Please try again.',
          );
        },
      });
  }

  retryLoading(): void {
    this.loadFormData();
  }

  private updateEndDateRequirement(): void {
    const control = this.form.controls.endDate;

    control.setValidators(this.selectedProject()?.targetEndDate ? [Validators.required] : []);

    control.updateValueAndValidity({ emitEvent: false });
  }

  private refreshEligibleSkill(): void {
    const currentSkillId = this.form.controls.skillId.value;

    if (
      currentSkillId !== null &&
      !this.eligibleSkills().some((skill) => skill.id === currentSkillId)
    ) {
      this.form.controls.skillId.setValue(null, {
        emitEvent: false,
      });

      this.refreshChangeTracking();
    }
  }

  private parseDate(value: string): Date {
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day);
  }

  private formatDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
  }

  private displayDate(value: string | null): string {
    if (!value) {
      return 'Open-ended';
    }

    return new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(`${value}T00:00:00Z`));
  }

  private getSkillName(skillId: number): string {
    const allocation = this.allocation();

    if (allocation?.skill.id === skillId) {
      return allocation.skill.name;
    }

    return this.eligibleSkills().find((skill) => skill.id === skillId)?.name ?? `Skill #${skillId}`;
  }

  private showValidationToast(): void {
    this.messageService.add({
      severity: 'warn',
      summary: 'Validation Failed',
      detail: 'Please correct the highlighted fields before continuing.',
      life: 4000,
    });
  }

  private scrollToFirstInvalidField(): void {
    const fieldOrder = [
      'employeeId',
      'projectId',
      'skillId',
      'allocationPercentage',
      'startDate',
      'endDate',
    ];

    let invalidField = fieldOrder.find((fieldName) => {
      const control = this.form.get(fieldName);
      return control?.enabled && control.invalid;
    });

    if (!invalidField && this.form.hasError('invalidDateRange')) {
      invalidField = 'endDate';
    }

    if (!invalidField) {
      return;
    }

    const targetField = invalidField;

    requestAnimationFrame(() => {
      const element = this.elementRef.nativeElement.querySelector(
        `[data-field="${targetField}"]`,
      ) as HTMLElement | null;

      if (!element) {
        return;
      }

      element.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });

      const input = element.querySelector(
        'input:not([disabled]), textarea:not([disabled]), [role="combobox"]:not([aria-disabled="true"])',
      ) as HTMLElement | null;

      input?.focus({ preventScroll: true });
    });
  }

  private getSaveErrorMessage(error: HttpErrorResponse): string {
    if (error.status === 403) {
      return 'You do not have permission to manage allocations for this project.';
    }

    if (error.status === 0) {
      return 'Unable to connect to the server. Please try again.';
    }

    const backendMessage = error.error?.message;

    if (typeof backendMessage === 'string' && backendMessage.trim()) {
      return backendMessage;
    }

    return this.isEditMode()
      ? 'Unable to update allocation. Please try again.'
      : 'Unable to create allocation. Please try again.';
  }

  private buildReviewFields(
    allocation: AllocationResponse,
    proposed: UpdateAllocationRequest,
  ): ReviewField[] {
    return [
      {
        label: 'Skill',
        previous: allocation.skill.name,
        proposed: this.getSkillName(proposed.skillId),
        changed: allocation.skill.id !== proposed.skillId,
      },
      {
        label: 'Allocation',
        previous: `${allocation.allocationPercentage}%`,
        proposed: `${proposed.allocationPercentage}%`,
        changed: allocation.allocationPercentage !== proposed.allocationPercentage,
      },
      {
        label: 'Start Date',
        previous: this.displayDate(allocation.startDate),
        proposed: this.displayDate(proposed.startDate),
        changed: allocation.startDate !== proposed.startDate,
      },
      {
        label: 'End Date',
        previous: this.displayDate(allocation.endDate),
        proposed: this.displayDate(proposed.endDate),
        changed: allocation.endDate !== proposed.endDate,
      },
    ];
  }

  private openEditReview(request: UpdateAllocationRequest): void {
    const allocation = this.allocation();

    if (!allocation || this.submitting() || this.reviewDialogVisible()) {
      return;
    }

    // Capture the exact values that will be submitted.
    const snapshot: UpdateAllocationRequest = { ...request };

    this.pendingUpdate.set(snapshot);
    this.reviewFields.set(this.buildReviewFields(allocation, snapshot));
    this.reviewDialogVisible.set(true);
  }

  cancelEditReview(): void {
    if (this.submitting()) {
      return;
    }

    this.reviewDialogVisible.set(false);
    this.pendingUpdate.set(null);
    this.reviewFields.set([]);
  }

  onReviewDialogVisibleChange(visible: boolean): void {
    if (!visible && this.submitting()) {
      return;
    }

    if (!visible) {
      this.cancelEditReview();
    }
  }

  confirmEditReview(): void {
    const allocationId = this.allocationId();
    const request = this.pendingUpdate();

    if (allocationId === null || !request || this.submitting() || !this.reviewDialogVisible()) {
      return;
    }

    this.saveAllocation(this.allocationApi.updateAllocation(allocationId, request), true);
  }

  private saveAllocation(
    request$: ReturnType<AllocationApiService['createAllocation']>,
    isUpdate: boolean,
  ): void {
    if (this.submitting()) {
      return;
    }

    this.submitting.set(true);
    this.form.disable({ emitEvent: false });

    request$
      .pipe(
        finalize(() => {
          this.submitting.set(false);
          this.form.enable({ emitEvent: false });

          if (this.isEditMode()) {
            this.form.controls.employeeId.disable({
              emitEvent: false,
            });
            this.form.controls.projectId.disable({
              emitEvent: false,
            });
          }
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (allocation) => {
          this.reviewDialogVisible.set(false);
          this.pendingUpdate.set(null);
          this.reviewFields.set([]);

          this.messageService.add({
            severity: 'success',
            summary: isUpdate ? 'Allocation Updated' : 'Allocation Created',
            detail: isUpdate
              ? 'Allocation updated successfully.'
              : 'Allocation created successfully.',
            life: 4000,
          });

          this.router.navigate(['/allocations', allocation.id]);
        },
        error: (error: HttpErrorResponse) => {
          this.reviewDialogVisible.set(false);
          this.pendingUpdate.set(null);
          this.reviewFields.set([]);

          this.messageService.add({
            severity: 'error',
            summary: isUpdate ? 'Update Failed' : 'Creation Failed',
            detail: this.getSaveErrorMessage(error),
            life: 5000,
          });
        },
      });
  }

  submit(): void {
    if (
      this.loading() ||
      this.submitting() ||
      this.reviewDialogVisible() ||
      this.employeeDetailsLoading() ||
      this.projectDetailsLoading() ||
      (this.isEditMode() && !this.hasChanges())
    ) {
      return;
    }

    this.form.markAllAsTouched();
    this.errorMessage.set(null);

    if (this.form.invalid) {
      this.showValidationToast();
      this.scrollToFirstInvalidField();
      return;
    }

    const employee = this.selectedEmployee();
    const project = this.selectedProject();

    if (!employee || !project) {
      this.errorMessage.set('Please select a valid employee and project.');
      return;
    }

    if (employee.employmentStatus !== 'ACTIVE') {
      this.errorMessage.set('Only active employees can be allocated.');
      return;
    }

    if (this.isTerminalProject() || !this.canManageProject()) {
      this.errorMessage.set('You cannot manage allocations for the selected project.');
      return;
    }

    const value = this.form.getRawValue();

    if (
      value.employeeId === null ||
      value.projectId === null ||
      value.skillId === null ||
      value.allocationPercentage === null ||
      value.startDate === null
    ) {
      return;
    }

    if (!this.eligibleSkills().some((skill) => skill.id === value.skillId)) {
      this.errorMessage.set(
        'The selected skill must belong to both the employee and project requirements.',
      );
      return;
    }

    const startDate = this.formatDate(value.startDate);
    const endDate = value.endDate ? this.formatDate(value.endDate) : null;

    if (startDate < project.startDate) {
      this.errorMessage.set('Allocation start date cannot be before the project start date.');
      return;
    }

    if (project.targetEndDate) {
      if (!endDate) {
        this.errorMessage.set('End date is required for projects with a target end date.');
        return;
      }

      if (endDate > project.targetEndDate) {
        this.errorMessage.set('Allocation end date cannot exceed the project target end date.');
        return;
      }
    }

    const commonData: UpdateAllocationRequest = {
      skillId: value.skillId,
      allocationPercentage: value.allocationPercentage,
      startDate,
      endDate,
    };

    if (this.isEditMode()) {
      this.openEditReview(commonData);
      return;
    }

    const createRequest: CreateAllocationRequest = {
      ...commonData,
      employeeId: value.employeeId,
      projectId: value.projectId,
    };

    this.saveAllocation(this.allocationApi.createAllocation(createRequest), false);
  }
}
