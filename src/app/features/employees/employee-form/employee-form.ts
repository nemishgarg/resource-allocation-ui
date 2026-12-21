import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  signal,
} from '@angular/core';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import {
  AbstractControl,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';

import { finalize, forkJoin } from 'rxjs';

import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectButtonModule } from 'primeng/selectbutton';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';

import { AuthService } from '../../../core/auth/auth.service';
import { EmployeeApiService } from '../employee-api.service';

import {
  DesignationResponse,
  EmployeeResponse,
  EmployeeSummaryResponse,
  SkillResponse,
} from '../employee.models';

import { CreateEmployeeRequest, UpdateEmployeeRequest } from './employee-form.models';

function nonBlankValidator(control: AbstractControl): ValidationErrors | null {
  const value = control.value;

  return typeof value === 'string' && value.trim() ? null : { required: true };
}

interface EditableEmployeeValues {
  firstName: string;
  lastName: string;
  designationId: number | null;
  managerId: number | null;
  skillIds: number[];
}

interface ReviewField {
  label: string;
  previous: string;
  proposed: string;
  changed: boolean;
}

@Component({
  selector: 'app-employee-form',
  imports: [
    RouterLink,
    ReactiveFormsModule,
    ButtonModule,
    DatePickerModule,
    DialogModule,
    InputTextModule,
    MessageModule,
    SelectButtonModule,
    SelectModule,
    SkeletonModule,
  ],
  templateUrl: './employee-form.html',
  styleUrl: './employee-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmployeeForm {
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly elementRef = inject(ElementRef<HTMLElement>);

  private readonly employeeApi = inject(EmployeeApiService);

  readonly authService = inject(AuthService);

  private readonly messageService = inject(MessageService);

  readonly employeeId = signal<number | null>(null);
  readonly employee = signal<EmployeeResponse | null>(null);

  readonly isEditMode = computed(() => this.employeeId() !== null);

  readonly loading = signal(false);
  readonly submitting = signal(false);
  readonly errorMessage = signal<string | null>(null);

  readonly designations = signal<DesignationResponse[]>([]);
  readonly managers = signal<EmployeeSummaryResponse[]>([]);
  readonly skills = signal<SkillResponse[]>([]);

  readonly availableManagers = computed(() =>
    this.managers().filter((manager) => manager.id !== this.employeeId()),
  );

  readonly cancelRoute = computed(() => {
    const id = this.employeeId();

    return id === null ? ['/employees'] : ['/employees', id];
  });

  readonly reviewDialogVisible = signal(false);
  readonly reviewFields = signal<ReviewField[]>([]);

  private readonly pendingUpdate = signal<UpdateEmployeeRequest | null>(null);

  readonly form = this.fb.group({
    firstName: ['', [Validators.required, Validators.maxLength(255), nonBlankValidator]],
    lastName: ['', [Validators.required, Validators.maxLength(255), nonBlankValidator]],
    email: ['', [Validators.required, Validators.email]],
    designationId: [null as number | null, Validators.required],
    managerId: [null as number | null],
    joinDate: [null as Date | null, Validators.required],
    skillIds: [[] as number[]],
  });

  private readonly currentEditableValues = signal<EditableEmployeeValues>(this.getEditableValues());

  readonly hasChanges = computed(() => {
    const employee = this.employee();

    if (!this.isEditMode()) {
      return true;
    }

    if (!employee) {
      return false;
    }

    const current = this.currentEditableValues();

    const originalSkillIds = employee.skills.map((skill) => skill.id).sort((a, b) => a - b);

    return (
      current.firstName !== employee.firstName.trim() ||
      current.lastName !== employee.lastName.trim() ||
      current.designationId !== employee.designation.id ||
      current.managerId !== (employee.manager?.id ?? null) ||
      JSON.stringify(current.skillIds) !== JSON.stringify(originalSkillIds)
    );
  });

  constructor() {
    const idParam = this.route.snapshot.paramMap.get('employeeId');

    if (idParam !== null) {
      const id = Number(idParam);

      if (!Number.isSafeInteger(id) || id <= 0) {
        this.errorMessage.set('Invalid employee ID.');
        return;
      }

      this.employeeId.set(id);
    }

    if (!this.authService.isAdmin()) {
      this.errorMessage.set('You do not have permission to manage employees.');
      return;
    }

    this.form.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.refreshChangeTracking());

    this.loadFormData();
  }

  private getEditableValues(): EditableEmployeeValues {
    const value = this.form.getRawValue();

    return {
      firstName: (value.firstName ?? '').trim(),
      lastName: (value.lastName ?? '').trim(),
      designationId: value.designationId,
      managerId: value.managerId,
      skillIds: [...(value.skillIds ?? [])].sort((a, b) => a - b),
    };
  }

  private refreshChangeTracking(): void {
    this.currentEditableValues.set(this.getEditableValues());
  }

  private loadFormData(): void {
    if (this.loading() || this.submitting()) {
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);

    const employeeId = this.employeeId();

    const requests = {
      designations: this.employeeApi.getDesignations(),
      managers: this.employeeApi.getManagerOptions(),
      skills: this.employeeApi.getSkills(),
      ...(employeeId !== null
        ? {
            employee: this.employeeApi.getEmployeeById(employeeId),
          }
        : {}),
    };

    forkJoin(requests)
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (result) => {
          this.designations.set(result.designations);
          this.managers.set(result.managers);
          this.skills.set(result.skills);

          if ('employee' in result && result.employee) {
            this.populateForm(result.employee as EmployeeResponse);
          }
        },

        error: (error: HttpErrorResponse) => {
          this.errorMessage.set(
            error.status === 404
              ? 'Employee not found.'
              : 'Unable to load employee form data. Please try again.',
          );
        },
      });
  }

  retryLoading(): void {
    if (this.authService.isAdmin()) {
      this.loadFormData();
    }
  }

  private populateForm(employee: EmployeeResponse): void {
    this.employee.set(employee);

    this.form.patchValue(
      {
        firstName: employee.firstName,
        lastName: employee.lastName,
        email: employee.email,
        designationId: employee.designation.id,
        managerId: employee.manager?.id ?? null,
        joinDate: this.parseDate(employee.joinDate),
        skillIds: employee.skills.map((skill) => skill.id),
      },
      { emitEvent: false },
    );

    this.form.controls.email.disable({
      emitEvent: false,
    });

    this.form.controls.joinDate.disable({
      emitEvent: false,
    });

    this.refreshChangeTracking();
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

  private getSaveErrorMessage(error: HttpErrorResponse): string {
    if (error.status === 403) {
      return 'You do not have permission to manage employees.';
    }

    if (error.status === 0) {
      return 'Unable to connect to the server. Please try again.';
    }

    const backendMessage = error.error?.message;

    if (typeof backendMessage === 'string' && backendMessage.trim()) {
      return backendMessage;
    }

    return this.isEditMode()
      ? 'Unable to update employee. Please try again.'
      : 'Unable to create employee. Please try again.';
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
      'firstName',
      'lastName',
      'email',
      'joinDate',
      'designationId',
      'managerId',
      'skillIds',
    ];

    const invalidField = fieldOrder.find((fieldName) => {
      const control = this.form.get(fieldName);

      return control?.enabled && control.invalid;
    });

    if (!invalidField) {
      return;
    }

    requestAnimationFrame(() => {
      const element = this.elementRef.nativeElement.querySelector(
        `[data-field="${invalidField}"]`,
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

  private designationName(id: number | null): string {
    if (id === null) {
      return 'Not assigned';
    }

    return (
      this.designations().find((designation) => designation.id === id)?.name ?? `Designation #${id}`
    );
  }

  private managerName(id: number | null): string {
    if (id === null) {
      return 'Not assigned';
    }

    return this.managers().find((manager) => manager.id === id)?.fullName ?? `Employee #${id}`;
  }

  private skillNames(ids: number[]): string {
    if (ids.length === 0) {
      return 'None';
    }

    return ids
      .map((id) => this.skills().find((skill) => skill.id === id)?.name ?? `Skill #${id}`)
      .sort()
      .join(', ');
  }

  private buildReviewFields(
    employee: EmployeeResponse,
    request: UpdateEmployeeRequest,
  ): ReviewField[] {
    const originalSkillIds = employee.skills.map((skill) => skill.id).sort((a, b) => a - b);

    const proposedSkillIds = [...request.skillIds].sort((a, b) => a - b);

    return [
      {
        label: 'First Name',
        previous: employee.firstName,
        proposed: request.firstName,
        changed: employee.firstName.trim() !== request.firstName,
      },
      {
        label: 'Last Name',
        previous: employee.lastName,
        proposed: request.lastName,
        changed: employee.lastName.trim() !== request.lastName,
      },
      {
        label: 'Designation',
        previous: employee.designation.name,
        proposed: this.designationName(request.designationId),
        changed: employee.designation.id !== request.designationId,
      },
      {
        label: 'Reporting Manager',
        previous: employee.manager?.fullName ?? 'Not assigned',
        proposed: this.managerName(request.managerId),
        changed: (employee.manager?.id ?? null) !== request.managerId,
      },
      {
        label: 'Skills',
        previous: this.skillNames(originalSkillIds),
        proposed: this.skillNames(proposedSkillIds),
        changed: JSON.stringify(originalSkillIds) !== JSON.stringify(proposedSkillIds),
      },
    ];
  }

  private openEditReview(request: UpdateEmployeeRequest): void {
    const employee = this.employee();

    if (!employee || this.submitting() || this.reviewDialogVisible()) {
      return;
    }

    const snapshot: UpdateEmployeeRequest = {
      ...request,
      skillIds: [...request.skillIds],
    };

    this.pendingUpdate.set(snapshot);

    this.reviewFields.set(this.buildReviewFields(employee, snapshot));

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
    if (!visible && !this.submitting()) {
      this.cancelEditReview();
    }
  }

  confirmEditReview(): void {
    const employeeId = this.employeeId();
    const request = this.pendingUpdate();

    if (employeeId === null || !request || this.submitting() || !this.reviewDialogVisible()) {
      return;
    }

    this.saveEmployee(this.employeeApi.updateEmployee(employeeId, request), true);
  }

  private saveEmployee(
    request$: ReturnType<EmployeeApiService['createEmployee']>,
    isUpdate: boolean,
  ): void {
    if (this.submitting()) {
      return;
    }

    this.submitting.set(true);

    this.form.disable({
      emitEvent: false,
    });

    request$
      .pipe(
        finalize(() => {
          this.submitting.set(false);

          this.form.enable({
            emitEvent: false,
          });

          if (this.isEditMode()) {
            this.form.controls.email.disable({
              emitEvent: false,
            });

            this.form.controls.joinDate.disable({
              emitEvent: false,
            });
          }
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (employee) => {
          this.reviewDialogVisible.set(false);
          this.pendingUpdate.set(null);
          this.reviewFields.set([]);

          this.messageService.add({
            severity: 'success',
            summary: isUpdate ? 'Employee Updated' : 'Employee Created',
            detail: `Employee ${employee.employeeCode} was ${
              isUpdate ? 'updated' : 'created'
            } successfully.`,
            life: 4000,
          });

          if (isUpdate) {
            this.router.navigate(['/employees', employee.id]);
          } else {
            this.router.navigate(['/employees']);
          }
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
      !this.authService.isAdmin() ||
      (this.isEditMode() && (!this.employee() || !this.hasChanges()))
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

    const value = this.form.getRawValue();

    if (value.designationId === null || !value.joinDate) {
      return;
    }

    if (this.employeeId() !== null && value.managerId === this.employeeId()) {
      this.errorMessage.set('An employee cannot be their own reporting manager.');
      return;
    }

    const commonData: UpdateEmployeeRequest = {
      firstName: value.firstName!.trim(),
      lastName: value.lastName!.trim(),
      designationId: value.designationId,
      managerId: value.managerId,
      skillIds: value.skillIds ?? [],
    };

    if (this.isEditMode()) {
      this.openEditReview(commonData);
      return;
    }

    const request: CreateEmployeeRequest = {
      ...commonData,
      email: value.email!.trim(),
      joinDate: this.formatDate(value.joinDate),
    };

    this.saveEmployee(this.employeeApi.createEmployee(request), false);
  }
}
