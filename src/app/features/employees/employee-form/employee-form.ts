import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { HttpErrorResponse } from '@angular/common/http';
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

@Component({
  selector: 'app-employee-form',
  imports: [
    RouterLink,
    ReactiveFormsModule,
    ButtonModule,
    DatePickerModule,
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

  readonly form = this.fb.group({
    firstName: ['', [Validators.required, Validators.maxLength(255), nonBlankValidator]],
    lastName: ['', [Validators.required, Validators.maxLength(255), nonBlankValidator]],
    email: ['', [Validators.required, Validators.email]],
    designationId: [null as number | null, Validators.required],
    managerId: [null as number | null],
    joinDate: [null as Date | null, Validators.required],
    skillIds: [[] as number[]],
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

    this.loadFormData();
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
      ...(employeeId !== null ? { employee: this.employeeApi.getEmployeeById(employeeId) } : {}),
    };

    forkJoin(requests)
      .pipe(finalize(() => this.loading.set(false)))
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

    this.form.patchValue({
      firstName: employee.firstName,
      lastName: employee.lastName,
      email: employee.email,
      designationId: employee.designation.id,
      managerId: employee.manager?.id ?? null,
      joinDate: this.parseDate(employee.joinDate),
      skillIds: employee.skills.map((skill) => skill.id),
    });

    this.form.controls.email.disable();
    this.form.controls.joinDate.disable();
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

  submit(): void {
    if (
      this.loading() ||
      this.submitting() ||
      !this.authService.isAdmin() ||
      (this.isEditMode() && !this.employee())
    ) {
      return;
    }

    this.form.markAllAsTouched();
    this.errorMessage.set(null);

    if (this.form.invalid) {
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

    const commonData = {
      firstName: value.firstName!.trim(),
      lastName: value.lastName!.trim(),
      designationId: value.designationId,
      managerId: value.managerId,
      skillIds: value.skillIds ?? [],
    };

    const employeeId = this.employeeId();

    const request$ =
      employeeId !== null
        ? this.employeeApi.updateEmployee(employeeId, commonData satisfies UpdateEmployeeRequest)
        : this.employeeApi.createEmployee({
            ...commonData,
            email: value.email!.trim(),
            joinDate: this.formatDate(value.joinDate),
          } satisfies CreateEmployeeRequest);

    this.submitting.set(true);
    this.form.disable();

    request$
      .pipe(
        finalize(() => {
          this.submitting.set(false);
          this.form.enable();

          if (this.isEditMode()) {
            this.form.controls.email.disable();
            this.form.controls.joinDate.disable();
          }
        }),
      )
      .subscribe({
        next: (employee) => {
          const isUpdate = employeeId !== null;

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
          this.messageService.add({
            severity: 'error',
            summary: employeeId !== null ? 'Update Failed' : 'Creation Failed',
            detail: this.getSaveErrorMessage(error),
            life: 5000,
          });
        },
      });
  }
}
