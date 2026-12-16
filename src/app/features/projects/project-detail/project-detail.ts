import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';

import { DatePipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { TableModule } from 'primeng/table';
import { TagModule } from 'primeng/tag';

import { AuthService } from '../../../core/auth/auth.service';
import { CurrentUserService } from '../../../core/auth/current-user.service';

import { ProjectApiService } from '../project-api.service';
import { ProjectDetailResponse } from '../project-form/project-form.models';
import { ProjectStatus } from '../project.models';

@Component({
  selector: 'app-project-detail',
  imports: [
    DatePipe,
    DecimalPipe,
    RouterLink,
    ButtonModule,
    TagModule,
    SkeletonModule,
    MessageModule,
    TableModule,
  ],
  templateUrl: './project-detail.html',
  styleUrl: './project-detail.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProjectDetail {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly projectApi = inject(ProjectApiService);

  private readonly authService = inject(AuthService);
  private readonly currentUserService = inject(CurrentUserService);

  readonly loading = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly notFound = signal(false);

  readonly project = signal<ProjectDetailResponse | null>(null);

  readonly canEdit = computed(() => {
    const project = this.project();

    if (!project) {
      return false;
    }

    // Completed and cancelled projects cannot be edited.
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

  readonly totalRequiredCapacity = computed(() => {
    return (
      this.project()?.requirements.reduce(
        (total, requirement) => total + requirement.requiredCapacityPercentage,
        0,
      ) ?? 0
    );
  });

  readonly totalRequiredFte = computed(() => {
    return this.totalRequiredCapacity() / 100;
  });

  constructor() {
    const projectId = Number(this.route.snapshot.paramMap.get('projectId'));

    if (!Number.isSafeInteger(projectId) || projectId <= 0) {
      this.errorMessage.set('Invalid project ID.');
      return;
    }

    this.loadProject(projectId);
  }

  loadProject(projectId: number): void {
    this.loading.set(true);
    this.errorMessage.set(null);
    this.notFound.set(false);

    this.projectApi
      .getProjectById(projectId)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (project) => {
          this.project.set(project);
        },
        error: (error: HttpErrorResponse) => {
          this.project.set(null);

          if (error.status === 404) {
            this.notFound.set(true);
            this.errorMessage.set('Project not found.');
            return;
          }

          this.errorMessage.set('Unable to load project details. Please try again.');
        },
      });
  }

  retry(): void {
    const projectId = Number(this.route.snapshot.paramMap.get('projectId'));

    if (Number.isSafeInteger(projectId) && projectId > 0) {
      this.loadProject(projectId);
    }
  }

  editProject(): void {
    const project = this.project();

    if (!project || !this.canEdit()) {
      return;
    }

    this.router.navigate(['/projects', project.id, 'edit']);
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
}
