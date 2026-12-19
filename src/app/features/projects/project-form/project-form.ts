import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';

import {
  AbstractControl,
  FormArray,
  FormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';

import { finalize, forkJoin } from 'rxjs';

import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { DatePickerModule } from 'primeng/datepicker';
import { InputNumberModule } from 'primeng/inputnumber';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';
import { SelectModule } from 'primeng/select';
import { SkeletonModule } from 'primeng/skeleton';
import { TextareaModule } from 'primeng/textarea';

import { AuthService } from '../../../core/auth/auth.service';
import { CurrentUserService } from '../../../core/auth/current-user.service';

import { ProjectApiService } from '../project-api.service';

import {
  CreateProjectRequest,
  ProjectDetailResponse,
  SkillResponse,
  UpdateProjectRequest,
} from './project-form.models';

import { EmployeeSummaryResponse } from '../../employees/employee.models';

import { ProjectStatus } from '../project.models';

function nonBlankValidator(control: AbstractControl): ValidationErrors | null {
  const value = control.value;

  if (typeof value !== 'string' || !value.trim()) {
    return { required: true };
  }

  return null;
}

function wholeNumberValidator(control: AbstractControl): ValidationErrors | null {
  const value = control.value;

  if (value == null || value === '') {
    return null;
  }

  return Number.isInteger(value) ? null : { wholeNumber: true };
}

@Component({
  selector: 'app-project-form',
  imports: [
    RouterLink,
    ReactiveFormsModule,
    ButtonModule,
    InputTextModule,
    TextareaModule,
    DatePickerModule,
    SelectModule,
    InputNumberModule,
    MessageModule,
    SkeletonModule,
  ],
  templateUrl: './project-form.html',
  styleUrl: './project-form.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectForm {
  private readonly fb = inject(FormBuilder);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  private readonly projectApi = inject(ProjectApiService);
  private readonly authService = inject(AuthService);
  private readonly currentUserService = inject(CurrentUserService);
  private readonly messageService = inject(MessageService);

  readonly projectId = signal<number | null>(null);
  readonly project = signal<ProjectDetailResponse | null>(null);

  readonly isEditMode = computed(() => this.projectId() !== null);

  readonly loading = signal(false);
  readonly submitting = signal(false);
  readonly errorMessage = signal<string | null>(null);

  readonly owners = signal<EmployeeSummaryResponse[]>([]);
  readonly skills = signal<SkillResponse[]>([]);
  readonly selectedSkillIds = signal<number[]>([]);

  readonly canEdit = computed(() => {
    const project = this.project();

    if (!project) {
      return false;
    }

    // Terminal projects are read-only.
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

  readonly isTerminalStatus = computed(() => {
    const status = this.project()?.status;

    return status === 'COMPLETED' || status === 'CANCELLED';
  });

  readonly statusOptions: {
    label: string;
    value: ProjectStatus;
  }[] = [
    { label: 'Planned', value: 'PLANNED' },
    { label: 'Active', value: 'ACTIVE' },
    { label: 'Completed', value: 'COMPLETED' },
    { label: 'Cancelled', value: 'CANCELLED' },
  ];

  readonly form = this.fb.group({
    name: ['', [Validators.required, Validators.maxLength(255), nonBlankValidator]],
    description: [''],
    startDate: [null as Date | null, Validators.required],
    targetEndDate: [null as Date | null],
    ownerId: [null as number | null, Validators.required],
    status: ['PLANNED' as ProjectStatus, Validators.required],
    requirements: this.fb.array([this.createRequirementGroup()]),
  });

  readonly cancelRoute = computed(() => {
    const id = this.projectId();

    return id === null ? ['/projects'] : ['/projects', id];
  });

  constructor() {
    const idParam = this.route.snapshot.paramMap.get('projectId');

    if (idParam !== null) {
      const id = Number(idParam);

      if (!Number.isSafeInteger(id) || id <= 0) {
        this.errorMessage.set('Invalid project ID.');
        return;
      }

      this.projectId.set(id);
    }

    this.loadFormData();
  }

  get requirements(): FormArray {
    return this.form.controls.requirements;
  }

  private createRequirementGroup(skillId: number | null = null, capacity: number | null = 100) {
    return this.fb.group({
      skillId: [skillId, Validators.required],
      requiredCapacityPercentage: [
        capacity,
        [Validators.required, Validators.min(1), wholeNumberValidator],
      ],
    });
  }

  canAddSkill(): boolean {
    if (
      this.loading() ||
      this.submitting() ||
      this.skills().length === 0 ||
      this.requirements.length >= this.skills().length
    ) {
      return false;
    }

    const lastRequirement = this.requirements.at(this.requirements.length - 1);

    return lastRequirement?.get('skillId')?.value != null;
  }

  getAvailableSkills(index: number): SkillResponse[] {
    const currentSkillId = this.requirements.at(index).value.skillId;

    const selectedIds = this.selectedSkillIds();

    return this.skills().filter(
      (skill) => skill.id === currentSkillId || !selectedIds.includes(skill.id),
    );
  }

  onSkillChange(): void {
    const selectedIds = this.requirements.controls
      .map((control) => control.value.skillId)
      .filter((id): id is number => id != null);

    this.selectedSkillIds.set(selectedIds);
  }

  addRequirement(): void {
    if (!this.canAddSkill()) {
      return;
    }

    this.requirements.push(this.createRequirementGroup());
  }

  removeRequirement(index: number): void {
    if (
      this.submitting() ||
      this.requirements.length <= 1 ||
      index < 0 ||
      index >= this.requirements.length
    ) {
      return;
    }

    this.requirements.removeAt(index);
    this.onSkillChange();
  }

  private loadFormData(): void {
    if (this.loading() || this.submitting()) {
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);

    const projectId = this.projectId();

    const requests = {
      owners: this.projectApi.getEligibleOwners(),
      skills: this.projectApi.getSkills(),
      ...(projectId !== null
        ? {
            project: this.projectApi.getProjectById(projectId),
          }
        : {}),
    };

    forkJoin(requests)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (result) => {
          this.owners.set(result.owners);
          this.skills.set(result.skills);

          if ('project' in result && result.project) {
            this.populateForm(result.project as ProjectDetailResponse);
          }
        },
        error: (error: HttpErrorResponse) => {
          if (error.status === 404 && projectId !== null) {
            this.errorMessage.set('Project not found.');
            return;
          }

          this.errorMessage.set('Unable to load project form data. Please try again.');
        },
      });
  }

  retryLoading(): void {
    this.loadFormData();
  }

  private populateForm(project: ProjectDetailResponse): void {
    this.project.set(project);

    if (!this.canEdit()) {
      if (project.status === 'COMPLETED' || project.status === 'CANCELLED') {
        this.errorMessage.set('Completed or cancelled projects are read-only.');
      } else {
        this.errorMessage.set('You do not have permission to edit this project.');
      }

      return;
    }

    this.form.patchValue({
      name: project.name,
      description: project.description ?? '',
      startDate: this.parseDate(project.startDate),
      targetEndDate: project.targetEndDate ? this.parseDate(project.targetEndDate) : null,
      ownerId: project.ownerId,
      status: project.status,
    });

    this.requirements.clear();

    for (const requirement of project.requirements) {
      this.requirements.push(
        this.createRequirementGroup(requirement.skillId, requirement.requiredCapacityPercentage),
      );
    }

    if (this.requirements.length === 0) {
      this.requirements.push(this.createRequirementGroup());
    }

    this.onSkillChange();

    if (project.status !== 'PLANNED') {
      this.form.controls.startDate.disable();
    }

    if (this.isTerminalStatus()) {
      this.form.controls.status.disable();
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

  private hasDuplicateSkills(): boolean {
    const skillIds = this.requirements.controls
      .map((control) => control.value.skillId)
      .filter((id): id is number => id != null);

    return new Set(skillIds).size !== skillIds.length;
  }

  private getSaveErrorMessage(error: HttpErrorResponse): string {
    if (error.status === 403) {
      return 'You do not have permission to modify this project.';
    }

    if (error.status === 0) {
      return 'Unable to connect to the server. Please try again.';
    }

    const backendMessage = error.error?.message;

    if (typeof backendMessage === 'string' && backendMessage.trim().length > 0) {
      return backendMessage;
    }

    return this.isEditMode()
      ? 'Unable to update project. Please try again.'
      : 'Unable to create project. Please try again.';
  }

  submit(): void {
    if (this.submitting() || this.loading() || (this.isEditMode() && !this.canEdit())) {
      return;
    }

    this.form.markAllAsTouched();
    this.errorMessage.set(null);

    if (this.form.invalid) {
      return;
    }

    if (this.hasDuplicateSkills()) {
      this.errorMessage.set('Each skill can only be added once.');
      return;
    }

    const value = this.form.getRawValue();

    if (!value.startDate || value.ownerId == null) {
      return;
    }

    if (value.targetEndDate && value.targetEndDate < value.startDate) {
      this.errorMessage.set('Target end date cannot be before the start date.');
      return;
    }

    const requirements = value.requirements.map((requirement) => ({
      skillId: requirement.skillId!,
      requiredCapacityPercentage: requirement.requiredCapacityPercentage!,
    }));

    const commonData = {
      name: value.name!.trim(),
      description: value.description?.trim() || null,
      startDate: this.formatDate(value.startDate),
      targetEndDate: value.targetEndDate ? this.formatDate(value.targetEndDate) : null,
      ownerId: value.ownerId,
      requirements,
    };

    const projectId = this.projectId();

    this.submitting.set(true);
    this.form.disable();

    const request$ =
      projectId !== null
        ? this.projectApi.updateProject(projectId, {
            ...commonData,
            status: value.status!,
          } satisfies UpdateProjectRequest)
        : this.projectApi.createProject(commonData satisfies CreateProjectRequest);

    request$
      .pipe(
        finalize(() => {
          this.submitting.set(false);
          this.form.enable();

          if (this.isEditMode() && this.project()?.status !== 'PLANNED') {
            this.form.controls.startDate.disable();
          }

          if (this.isTerminalStatus()) {
            this.form.controls.status.disable();
          }
        }),
      )
      .subscribe({
        next: (project) => {
          const isUpdate = projectId !== null;

          this.messageService.add({
            severity: 'success',
            summary: isUpdate ? 'Project Updated' : 'Project Created',
            detail: `Project ${project.projectCode} was ${
              isUpdate ? 'updated' : 'created'
            } successfully.`,
            life: 4000,
          });

          if (isUpdate) {
            this.router.navigate(['/projects', project.id]);
          } else {
            this.router.navigate(['/projects']);
          }
        },

        error: (error: HttpErrorResponse) => {
          this.messageService.add({
            severity: 'error',
            summary: projectId !== null ? 'Update Failed' : 'Creation Failed',
            detail: this.getSaveErrorMessage(error),
            life: 5000,
          });
        },
      });
  }
}
