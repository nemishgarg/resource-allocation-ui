import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';

import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';

import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { ConfirmationService, MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { ConfirmDialogModule } from 'primeng/confirmdialog';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';

import { AllocationApiService } from '../allocation-api.service';

import { AllocationResponse, AllocationStatusFilter } from '../allocation.models';

@Component({
  selector: 'app-allocation-detail',
  imports: [
    DatePipe,
    RouterLink,
    ButtonModule,
    ConfirmDialogModule,
    MessageModule,
    SkeletonModule,
    TagModule,
  ],
  templateUrl: './allocation-detail.html',
  styleUrl: './allocation-detail.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AllocationDetail {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly allocationApi = inject(AllocationApiService);

  private readonly confirmationService = inject(ConfirmationService);
  private readonly messageService = inject(MessageService);

  readonly allocationId = signal<number | null>(null);
  readonly allocation = signal<AllocationResponse | null>(null);

  readonly loading = signal(false);
  readonly deleting = signal(false);

  readonly errorMessage = signal<string | null>(null);
  readonly notFound = signal(false);

  constructor() {
    const id = Number(this.route.snapshot.paramMap.get('allocationId'));

    if (!Number.isSafeInteger(id) || id <= 0) {
      this.errorMessage.set('Invalid allocation ID.');
      return;
    }

    this.allocationId.set(id);
    this.loadAllocation();
  }

  loadAllocation(): void {
    const id = this.allocationId();

    if (id === null || this.loading()) {
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);
    this.notFound.set(false);

    this.allocationApi
      .getAllocationById(id)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (allocation) => {
          this.allocation.set(allocation);
        },
        error: (error: HttpErrorResponse) => {
          this.allocation.set(null);

          if (error.status === 404) {
            this.notFound.set(true);
            this.errorMessage.set('Allocation not found.');
            return;
          }

          this.errorMessage.set('Unable to load allocation details. Please try again.');
        },
      });
  }

  confirmDeletion(): void {
    const allocation = this.allocation();

    if (!allocation || !allocation.canDelete || this.deleting()) {
      return;
    }

    const endDate = allocation.endDate ? ` to ${allocation.endDate}` : ' (open-ended)';

    this.confirmationService.confirm({
      header: 'Delete Allocation?',
      message:
        `Are you sure you want to permanently delete the allocation for ` +
        `${allocation.employee.fullName} on ${allocation.project.name}? ` +
        `Skill: ${allocation.skill.name}. ` +
        `Capacity: ${allocation.allocationPercentage}%. ` +
        `Period: ${allocation.startDate}${endDate}. ` +
        `This action cannot be undone and may affect historical reports.`,
      icon: 'pi pi-exclamation-triangle',
      acceptLabel: 'Delete Allocation',
      rejectLabel: 'Cancel',
      acceptButtonStyleClass: 'p-button-danger',
      rejectButtonStyleClass: 'p-button-secondary p-button-outlined',
      accept: () => this.deleteAllocation(allocation.id),
    });
  }

  private deleteAllocation(allocationId: number): void {
    if (this.deleting()) {
      return;
    }

    this.deleting.set(true);

    this.allocationApi
      .deleteAllocation(allocationId)
      .pipe(finalize(() => this.deleting.set(false)))
      .subscribe({
        next: () => {
          this.messageService.add({
            severity: 'success',
            summary: 'Allocation Deleted',
            detail: 'Allocation deleted successfully.',
            life: 4000,
          });

          this.router.navigate(['/allocations']);
        },
        error: (error: HttpErrorResponse) => {
          const backendMessage = error.error?.message;

          this.messageService.add({
            severity: 'error',
            summary: 'Deletion Failed',
            detail:
              typeof backendMessage === 'string' && backendMessage.trim()
                ? backendMessage
                : 'Unable to delete allocation. Please try again.',
            life: 5000,
          });
        },
      });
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

  getStatusLabel(status: AllocationStatusFilter): string {
    return status.charAt(0) + status.slice(1).toLowerCase();
  }

  private formatDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
  }
}
