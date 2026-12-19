export type ProjectStatus = 'PLANNED' | 'ACTIVE' | 'COMPLETED' | 'CANCELLED';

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
