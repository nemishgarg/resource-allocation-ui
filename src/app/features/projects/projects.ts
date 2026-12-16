import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';

import { DatePipe } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { TableModule, TablePageEvent } from 'primeng/table';
import { TagModule } from 'primeng/tag';
import { TooltipModule } from 'primeng/tooltip';

import { AuthService } from '../../core/auth/auth.service';
import { CurrentUserService } from '../../core/auth/current-user.service';

import { ProjectApiService } from './project-api.service';

import { ProjectListResponse, ProjectStatus } from './project.models';

@Component({
  selector: 'app-projects',
  imports: [
    DatePipe,
    RouterLink,
    ButtonModule,
    TableModule,
    TagModule,
    MessageModule,
    TooltipModule,
  ],
  templateUrl: './projects.html',
  styleUrl: './projects.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Projects {
  private readonly projectApi = inject(ProjectApiService);
  private readonly router = inject(Router);

  readonly authService = inject(AuthService);
  private readonly currentUserService = inject(CurrentUserService);

  readonly projects = signal<ProjectListResponse[]>([]);
  readonly loading = signal(false);
  readonly errorMessage = signal<string | null>(null);

  readonly totalRecords = signal(0);
  readonly pageSize = signal(10);
  readonly currentPage = signal(0);

  readonly pageSizeOptions = [10, 20, 50];

  constructor() {
    this.loadProjects();
  }

  loadProjects(page: number = this.currentPage(), size: number = this.pageSize()): void {
    if (this.loading()) {
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);

    this.projectApi
      .getProjects(page, size)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (response) => {
          this.projects.set(response.content);
          this.totalRecords.set(response.totalElements);
          this.currentPage.set(response.number);
          this.pageSize.set(response.size);
        },
        error: () => {
          this.errorMessage.set('Unable to load projects. Please try again.');
        },
      });
  }

  onPageChange(event: TablePageEvent): void {
    const size = event.rows ?? this.pageSize();
    const page = Math.floor((event.first ?? 0) / size);

    if (page === this.currentPage() && size === this.pageSize()) {
      return;
    }

    this.loadProjects(page, size);
  }

  canCreateProject(): boolean {
    return this.authService.isAdmin() || this.authService.isManager();
  }

  canEditProject(project: ProjectListResponse): boolean {
    // Terminal projects are permanently read-only.
    if (project.status === 'COMPLETED' || project.status === 'CANCELLED') {
      return false;
    }

    // ADMIN can edit any non-terminal project.
    if (this.authService.isAdmin()) {
      return true;
    }

    // MANAGER can edit only owned, non-terminal projects.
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
