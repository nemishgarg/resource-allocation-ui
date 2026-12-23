export type ProjectStatus = 'PLANNED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';

export type StaffingHealth = 'UNDERSTAFFED' | 'OVERSTAFFED' | 'FULLY_STAFFED';

export interface ProjectListResponse {
  id: number;
  projectCode: string;
  name: string;
  ownerId: number;
  ownerName: string;
  status: ProjectStatus;
  targetEndDate: string | null;
}

export interface PageResponse<T> {
  content: T[];
  totalElements: number;
  totalPages: number;
  number: number;
  size: number;
  first: boolean;
  last: boolean;
  empty: boolean;
}

export interface ProjectSummaryResponse {
  id: number;
  projectCode: string;
  name: string;
}

export interface ProjectListingFilters {
  search: string;
  ownerId: number | null;
  status: ProjectStatus | null;
}

export interface ProjectListingSort {
  field: string;
  order: 1 | -1;
}
