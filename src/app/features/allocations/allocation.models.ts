import type { EmployeeSummaryResponse } from '../employees/employee.models';
import type { ProjectSummaryResponse } from '../projects/project.models';
import type { SkillResponse } from '../projects/project-form/project-form.models';

export type AllocationStatusFilter = 'ACTIVE' | 'UPCOMING' | 'COMPLETED';

export interface AllocationResponse {
  id: number;
  employee: EmployeeSummaryResponse;
  project: ProjectSummaryResponse;
  skill: SkillResponse;
  allocationPercentage: number;
  startDate: string;
  endDate: string | null;
  canEdit: boolean;
  canDelete: boolean;
}

export interface CreateAllocationRequest {
  employeeId: number;
  projectId: number;
  skillId: number;
  allocationPercentage: number;
  startDate: string;
  endDate: string | null;
}

export interface UpdateAllocationRequest {
  skillId: number;
  allocationPercentage: number;
  startDate: string;
  endDate: string | null;
}

export interface AllocationFilters {
  employeeId: number | null;
  projectId: number | null;
  skillId: number | null;
  status: AllocationStatusFilter | null;
}

export interface AllocationSort {
  field: string;
  order: 1 | -1;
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
