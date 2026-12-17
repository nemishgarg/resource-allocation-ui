import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../enviroments/environment';

import {
  DesignationResponse,
  EmployeeResponse,
  EmployeeRolesResponse,
  EmployeeSummaryResponse,
  PageResponse,
  SkillResponse,
  UpdateEmployeeRolesRequest,
} from './employee.models';

import { CreateEmployeeRequest, UpdateEmployeeRequest } from './employee-form/employee-form.models';

@Injectable({
  providedIn: 'root',
})
export class EmployeeApiService {
  private readonly http = inject(HttpClient);

  private readonly employeeUrl = `${environment.apiUrl}/employees`;
  private readonly designationUrl = `${environment.apiUrl}/designations`;
  private readonly skillUrl = `${environment.apiUrl}/skills`;

  getEmployees(page: number, size: number): Observable<PageResponse<EmployeeResponse>> {
    const params = new HttpParams().set('page', page).set('size', size).set('sort', 'id,desc');

    return this.http.get<PageResponse<EmployeeResponse>>(this.employeeUrl, { params });
  }

  getEmployeeById(employeeId: number): Observable<EmployeeResponse> {
    return this.http.get<EmployeeResponse>(`${this.employeeUrl}/${employeeId}`);
  }

  getManagerOptions(): Observable<EmployeeSummaryResponse[]> {
    return this.http.get<EmployeeSummaryResponse[]>(`${this.employeeUrl}/summary`);
  }

  getDesignations(): Observable<DesignationResponse[]> {
    return this.http.get<DesignationResponse[]>(this.designationUrl);
  }

  getSkills(): Observable<SkillResponse[]> {
    return this.http.get<SkillResponse[]>(this.skillUrl);
  }

  createEmployee(request: CreateEmployeeRequest): Observable<EmployeeResponse> {
    return this.http.post<EmployeeResponse>(this.employeeUrl, request);
  }

  updateEmployee(employeeId: number, request: UpdateEmployeeRequest): Observable<EmployeeResponse> {
    return this.http.put<EmployeeResponse>(`${this.employeeUrl}/${employeeId}`, request);
  }

  getEmployeeRoles(employeeId: number): Observable<EmployeeRolesResponse> {
    return this.http.get<EmployeeRolesResponse>(`${this.employeeUrl}/${employeeId}/roles`);
  }

  updateEmployeeRoles(
    employeeId: number,
    request: UpdateEmployeeRolesRequest,
  ): Observable<EmployeeRolesResponse> {
    return this.http.put<EmployeeRolesResponse>(`${this.employeeUrl}/${employeeId}/roles`, request);
  }

  deactivateEmployee(employeeId: number): Observable<void> {
    return this.http.patch<void>(`${this.employeeUrl}/${employeeId}/deactivate`, {});
  }
}
