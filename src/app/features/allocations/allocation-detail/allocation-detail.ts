import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { ButtonModule } from 'primeng/button';
import { MessageModule } from 'primeng/message';
import { SkeletonModule } from 'primeng/skeleton';
import { TagModule } from 'primeng/tag';

import { AllocationApiService } from '../allocation-api.service';
import { AllocationResponse, AllocationStatusFilter } from '../allocation.models';

@Component({
  selector: 'app-allocation-detail',
  imports: [DatePipe, RouterLink, ButtonModule, MessageModule, SkeletonModule, TagModule],
  templateUrl: './allocation-detail.html',
  styleUrl: './allocation-detail.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AllocationDetail {
  private readonly route = inject(ActivatedRoute);
  private readonly allocationApi = inject(AllocationApiService);

  readonly allocationId = signal<number | null>(null);
  readonly allocation = signal<AllocationResponse | null>(null);

  readonly loading = signal(false);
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
