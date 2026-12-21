import { UserRole } from '../../core/auth/auth.models';

export type EmploymentStatus = 'ACTIVE' | 'INACTIVE';

export interface DesignationResponse {
  id: number;
  name: string;
}

export interface SkillResponse {
  id: number;
  name: string;
}

export interface EmployeeSummaryResponse {
  id: number;
  employeeCode: string;
  fullName: string;
}

export interface EmployeeResponse {
  id: number;
  employeeCode: string;
  firstName: string;
  lastName: string;
  email: string;
  designation: DesignationResponse;
  manager: EmployeeSummaryResponse | null;
  skills: SkillResponse[];
  employmentStatus: EmploymentStatus;
  joinDate: string;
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

export interface EmployeeListingFilters {
  search: string;
  email: string;
  designationId: number | null;
  employmentStatus: EmploymentStatus | null;
  managerId: number | null;
}

export interface EmployeeListingSort {
  field: string;
  order: 1 | -1;
}

export interface EmployeeRolesResponse {
  employeeId: number;
  roles: UserRole[];
}

export interface UpdateEmployeeRolesRequest {
  roles: UserRole[];
  confirmSelfDemotion: boolean;
}
