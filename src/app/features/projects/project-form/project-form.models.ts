import type { ProjectStatus } from '../project.models';

export interface SkillResponse {
  id: number;
  name: string;
}

export interface EmployeeSummaryResponse {
  id: number;
  employeeCode: string;
  fullName: string;
}

export interface ProjectRequirementRequest {
  skillId: number;
  requiredCapacityPercentage: number;
}

export interface CreateProjectRequest {
  name: string;
  description: string | null;
  startDate: string;
  targetEndDate: string | null;
  ownerId: number;
  requirements: ProjectRequirementRequest[];
}

export interface ProjectRequirementResponse {
  skillId: number;
  skillName: string;
  requiredCapacityPercentage: number;
}

export interface ProjectDetailResponse {
  id: number;
  projectCode: string;
  name: string;
  description: string | null;
  ownerId: number;
  ownerName: string;
  status: ProjectStatus;
  startDate: string;
  targetEndDate: string | null;
  requirements: ProjectRequirementResponse[];
}

export interface UpdateProjectRequest {
  name: string;
  description: string | null;
  ownerId: number;
  startDate: string;
  targetEndDate: string | null;
  status: ProjectStatus;
  requirements: ProjectRequirementRequest[];
}
