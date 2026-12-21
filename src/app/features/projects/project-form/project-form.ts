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
import { DialogModule } from 'primeng/dialog';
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

function projectDateRangeValidator(control: AbstractControl): ValidationErrors | null {
  const startDate = control.get('startDate')?.value as Date | null;
  const targetEndDate = control.get('targetEndDate')?.value as Date | null;

  if (startDate && targetEndDate && targetEndDate < startDate) {
    return { invalidDateRange: true };
  }

  return null;
}

interface EditableProjectRequirement {
  skillId: number | null;
  requiredCapacityPercentage: number | null;
}

interface EditableProjectValues {
  name: string;
  description: string | null;
  ownerId: number | null;
  startDate: string | null;
  targetEndDate: string | null;
  status: ProjectStatus;
  requirements: EditableProjectRequirement[];
}

interface ReviewField {
  label: string;
  previous: string;
  proposed: string;
  changed: boolean;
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
    DialogModule,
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

  private readonly destroyRef = inject(DestroyRef);
  private readonly elementRef = inject(ElementRef<HTMLElement>);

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

  readonly reviewDialogVisible = signal(false);
  readonly reviewFields = signal<ReviewField[]>([]);

  private readonly pendingUpdate = signal<UpdateProjectRequest | null>(null);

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

  readonly form = this.fb.group(
    {
      name: ['', [Validators.required, Validators.maxLength(255), nonBlankValidator]],
      description: [''],
      startDate: [null as Date | null, Validators.required],
      targetEndDate: [null as Date | null],
      ownerId: [null as number | null, Validators.required],
      status: ['PLANNED' as ProjectStatus, Validators.required],
      requirements: this.fb.array([this.createRequirementGroup()]),
    },
    {
      validators: projectDateRangeValidator,
    },
  );

  readonly cancelRoute = computed(() => {
    const id = this.projectId();

    return id === null ? ['/projects'] : ['/projects', id];
  });

  private readonly currentEditableValues = signal<EditableProjectValues>(this.getEditableValues());

  readonly hasChanges = computed(() => {
    const project = this.project();

    if (!this.isEditMode()) {
      return true;
    }

    if (!project) {
      return false;
    }

    const current = this.currentEditableValues();

    const originalRequirements = project.requirements
      .map((requirement) => ({
        skillId: requirement.skillId,
        requiredCapacityPercentage: requirement.requiredCapacityPercentage,
      }))
      .sort((a, b) => a.skillId - b.skillId);

    const currentRequirements = [...current.requirements].sort(
      (a, b) => (a.skillId ?? 0) - (b.skillId ?? 0),
    );

    return (
      current.name !== project.name.trim() ||
      current.description !== (project.description?.trim() || null) ||
      current.ownerId !== project.ownerId ||
      current.startDate !== project.startDate ||
      current.targetEndDate !== project.targetEndDate ||
      current.status !== project.status ||
      JSON.stringify(currentRequirements) !== JSON.stringify(originalRequirements)
    );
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

    this.setupChangeTracking();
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

  private setupChangeTracking(): void {
    this.form.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.refreshChangeTracking();
    });
  }

  private refreshChangeTracking(): void {
    this.currentEditableValues.set(this.getEditableValues());
  }

  private getEditableValues(): EditableProjectValues {
    const value = this.form.getRawValue();

    return {
      name: (value.name ?? '').trim(),
      description: value.description?.trim() || null,
      ownerId: value.ownerId,
      startDate: value.startDate ? this.formatDate(value.startDate) : null,
      targetEndDate: value.targetEndDate ? this.formatDate(value.targetEndDate) : null,
      status: value.status ?? 'PLANNED',
      requirements: value.requirements.map((requirement) => ({
        skillId: requirement.skillId,
        requiredCapacityPercentage: requirement.requiredCapacityPercentage,
      })),
    };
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
    this.refreshChangeTracking();
  }

  addRequirement(): void {
    if (!this.canAddSkill()) {
      return;
    }

    this.requirements.push(this.createRequirementGroup());

    this.refreshChangeTracking();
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
      .pipe(
        finalize(() => this.loading.set(false)),
        takeUntilDestroyed(this.destroyRef),
      )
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

    this.form.patchValue(
      {
        name: project.name,
        description: project.description ?? '',
        startDate: this.parseDate(project.startDate),
        targetEndDate: project.targetEndDate ? this.parseDate(project.targetEndDate) : null,
        ownerId: project.ownerId,
        status: project.status,
      },
      { emitEvent: false },
    );

    this.requirements.clear({
      emitEvent: false,
    });

    for (const requirement of project.requirements) {
      this.requirements.push(
        this.createRequirementGroup(requirement.skillId, requirement.requiredCapacityPercentage),
        { emitEvent: false },
      );
    }

    if (this.requirements.length === 0) {
      this.requirements.push(this.createRequirementGroup(), { emitEvent: false });
    }

    this.onSkillChange();

    if (project.status !== 'PLANNED') {
      this.form.controls.startDate.disable({
        emitEvent: false,
      });
    }

    if (this.isTerminalStatus()) {
      this.form.controls.status.disable({
        emitEvent: false,
      });
    }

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

  private displayDate(value: string | null): string {
    if (!value) {
      return 'Not specified';
    }

    const [year, month, day] = value.split('-').map(Number);

    return new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(new Date(year, month - 1, day));
  }

  private hasDuplicateSkills(): boolean {
    const skillIds = this.requirements.controls
      .map((control) => control.value.skillId)
      .filter((id): id is number => id != null);

    return new Set(skillIds).size !== skillIds.length;
  }

  private getOwnerName(ownerId: number): string {
    return this.owners().find((owner) => owner.id === ownerId)?.fullName ?? `Employee #${ownerId}`;
  }

  private getSkillName(skillId: number): string {
    return this.skills().find((skill) => skill.id === skillId)?.name ?? `Skill #${skillId}`;
  }

  private formatRequirements(
    requirements: {
      skillId: number;
      requiredCapacityPercentage: number;
    }[],
  ): string {
    if (requirements.length === 0) {
      return 'None';
    }

    return [...requirements]
      .sort((a, b) => this.getSkillName(a.skillId).localeCompare(this.getSkillName(b.skillId)))
      .map(
        (requirement) =>
          `${this.getSkillName(requirement.skillId)}: ${requirement.requiredCapacityPercentage}%`,
      )
      .join(', ');
  }

  private getSaveErrorMessage(error: HttpErrorResponse): string {
    if (error.status === 403) {
      return 'You do not have permission to modify this project.';
    }

    if (error.status === 0) {
      return 'Unable to connect to the server. Please try again.';
    }

    const backendMessage = error.error?.message;

    if (typeof backendMessage === 'string' && backendMessage.trim()) {
      return backendMessage;
    }

    return this.isEditMode()
      ? 'Unable to update project. Please try again.'
      : 'Unable to create project. Please try again.';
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
    const fieldOrder = ['name', 'description', 'startDate', 'targetEndDate', 'ownerId', 'status'];

    let invalidField = fieldOrder.find((fieldName) => {
      const control = this.form.get(fieldName);

      return control?.enabled && control.invalid;
    });

    if (!invalidField && this.form.hasError('invalidDateRange')) {
      invalidField = 'targetEndDate';
    }

    let requirementIndex: number | null = null;
    let requirementField: string | null = null;

    if (!invalidField) {
      for (let index = 0; index < this.requirements.length; index++) {
        const requirement = this.requirements.at(index);

        if (requirement.get('skillId')?.invalid) {
          requirementIndex = index;
          requirementField = 'skillId';
          break;
        }

        if (requirement.get('requiredCapacityPercentage')?.invalid) {
          requirementIndex = index;
          requirementField = 'requiredCapacityPercentage';
          break;
        }
      }
    }

    requestAnimationFrame(() => {
      const selector = invalidField
        ? `[data-field="${invalidField}"]`
        : requirementIndex !== null && requirementField
          ? `[data-requirement-index="${requirementIndex}"] [data-field="${requirementField}"]`
          : null;

      if (!selector) {
        return;
      }

      const element = this.elementRef.nativeElement.querySelector(selector) as HTMLElement | null;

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

      input?.focus({
        preventScroll: true,
      });
    });
  }

  private buildReviewFields(
    project: ProjectDetailResponse,
    proposed: UpdateProjectRequest,
  ): ReviewField[] {
    const previousRequirements = project.requirements.map((requirement) => ({
      skillId: requirement.skillId,
      requiredCapacityPercentage: requirement.requiredCapacityPercentage,
    }));

    const originalRequirements = [...previousRequirements].sort((a, b) => a.skillId - b.skillId);

    const proposedRequirements = [...proposed.requirements].sort((a, b) => a.skillId - b.skillId);

    return [
      {
        label: 'Project Name',
        previous: project.name,
        proposed: proposed.name,
        changed: project.name.trim() !== proposed.name,
      },
      {
        label: 'Description',
        previous: project.description || 'Not specified',
        proposed: proposed.description || 'Not specified',
        changed: (project.description?.trim() || null) !== proposed.description,
      },
      {
        label: 'Project Owner',
        previous: project.ownerName,
        proposed: this.getOwnerName(proposed.ownerId),
        changed: project.ownerId !== proposed.ownerId,
      },
      {
        label: 'Start Date',
        previous: this.displayDate(project.startDate),
        proposed: this.displayDate(proposed.startDate),
        changed: project.startDate !== proposed.startDate,
      },
      {
        label: 'Target End Date',
        previous: this.displayDate(project.targetEndDate),
        proposed: this.displayDate(proposed.targetEndDate),
        changed: project.targetEndDate !== proposed.targetEndDate,
      },
      {
        label: 'Status',
        previous: project.status.replaceAll('_', ' '),
        proposed: proposed.status.replaceAll('_', ' '),
        changed: project.status !== proposed.status,
      },
      {
        label: 'Resource Requirements',
        previous: this.formatRequirements(previousRequirements),
        proposed: this.formatRequirements(proposed.requirements),
        changed: JSON.stringify(originalRequirements) !== JSON.stringify(proposedRequirements),
      },
    ];
  }

  private openEditReview(request: UpdateProjectRequest): void {
    const project = this.project();

    if (!project || this.submitting() || this.reviewDialogVisible()) {
      return;
    }

    const snapshot: UpdateProjectRequest = {
      ...request,
      requirements: request.requirements.map((requirement) => ({ ...requirement })),
    };

    this.pendingUpdate.set(snapshot);

    this.reviewFields.set(this.buildReviewFields(project, snapshot));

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
    const projectId = this.projectId();
    const request = this.pendingUpdate();

    if (projectId === null || !request || this.submitting() || !this.reviewDialogVisible()) {
      return;
    }

    this.saveProject(this.projectApi.updateProject(projectId, request), true);
  }

  private saveProject(
    request$: ReturnType<ProjectApiService['createProject']>,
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

          if (this.isEditMode() && this.project()?.status !== 'PLANNED') {
            this.form.controls.startDate.disable({
              emitEvent: false,
            });
          }

          if (this.isTerminalStatus()) {
            this.form.controls.status.disable({
              emitEvent: false,
            });
          }
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (project) => {
          this.reviewDialogVisible.set(false);
          this.pendingUpdate.set(null);
          this.reviewFields.set([]);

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
      this.submitting() ||
      this.loading() ||
      this.reviewDialogVisible() ||
      (this.isEditMode() && (!this.canEdit() || !this.hasChanges()))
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

    if (this.hasDuplicateSkills()) {
      this.errorMessage.set('Each skill can only be added once.');
      this.showValidationToast();
      return;
    }

    const value = this.form.getRawValue();

    if (!value.startDate || value.ownerId === null) {
      return;
    }

    if (value.targetEndDate && value.targetEndDate < value.startDate) {
      this.errorMessage.set('Target end date cannot be before the start date.');
      this.showValidationToast();
      this.scrollToFirstInvalidField();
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

    if (this.isEditMode()) {
      const updateRequest: UpdateProjectRequest = {
        ...commonData,
        status: value.status!,
      };

      this.openEditReview(updateRequest);
      return;
    }

    const createRequest: CreateProjectRequest = commonData;

    this.saveProject(this.projectApi.createProject(createRequest), false);
  }
}
