export type StaffingStatus = 'UNDERSTAFFED' | 'FULLY_STAFFED' | 'OVERSTAFFED';

export interface DashboardOverviewResponse {
  understaffedProjects: number;
  overstaffedProjects: number;
  availableEmployees: number;
  fullyAllocatedEmployees: number;
  totalAvailableCapacity: number;
}

export interface EmployeeUtilizationResponse {
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  utilizationPercentage: number;
  availablePercentage: number;
  skills: string[];
}

export interface StaffingGapResponse {
  projectId: number;
  projectCode: string;
  projectName: string;
  skillId: number;
  skillName: string;
  requiredCapacity: number;
  allocatedCapacity: number;
  gapCapacity: number;
}

export interface ProjectStaffingStatusResponse {
  projectId: number;
  projectCode: string;
  projectName: string;
  requiredCapacity: number;
  allocatedCapacity: number;
  staffingStatus: StaffingStatus;
  nextStaffingRiskDate: string | null;
}

export interface UpcomingStaffingRiskResponse {
  projectId: number;
  projectCode: string;
  projectName: string;
  skillId: number;
  skillName: string;
  shortageDate: string;
  gapCapacity: number;
}
