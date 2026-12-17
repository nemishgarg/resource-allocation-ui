export interface CreateEmployeeRequest {
  firstName: string;
  lastName: string;
  email: string;
  designationId: number;
  managerId: number | null;
  joinDate: string;
  skillIds: number[];
}

export interface UpdateEmployeeRequest {
  firstName: string;
  lastName: string;
  designationId: number;
  managerId: number | null;
  skillIds: number[];
}
