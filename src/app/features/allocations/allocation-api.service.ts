import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../enviroments/environment';

import type { EmployeeSummaryResponse } from '../employees/employee.models';
import type { ProjectSummaryResponse } from '../projects/project.models';
import type { SkillResponse } from '../projects/project-form/project-form.models';

import {
  AllocationFilters,
  AllocationResponse,
  AllocationSort,
  CreateAllocationRequest,
  PageResponse,
  UpdateAllocationRequest,
} from './allocation.models';

interface MyAllocationFilters {
  projectId: number | null;
  skillId: number | null;
  status: AllocationFilters['status'];
}

@Injectable({
  providedIn: 'root',
})
export class AllocationApiService {
  private readonly http = inject(HttpClient);

  private readonly allocationUrl = `${environment.apiUrl}/allocations`;
  private readonly employeeUrl = `${environment.apiUrl}/employees`;
  private readonly projectUrl = `${environment.apiUrl}/projects`;
  private readonly skillUrl = `${environment.apiUrl}/skills`;

  getAllocations(
    page: number,
    size: number,
    filters: AllocationFilters,
    sorts: AllocationSort[],
  ): Observable<PageResponse<AllocationResponse>> {
    let params = new HttpParams().set('page', page).set('size', size);

    if (filters.employeeId !== null) {
      params = params.set('employeeId', filters.employeeId);
    }

    if (filters.projectId !== null) {
      params = params.set('projectId', filters.projectId);
    }

    if (filters.skillId !== null) {
      params = params.set('skillId', filters.skillId);
    }

    if (filters.status !== null) {
      params = params.set('status', filters.status);
    }

    for (const sort of sorts) {
      params = params.append('sort', `${sort.field},${sort.order === 1 ? 'asc' : 'desc'}`);
    }

    return this.http.get<PageResponse<AllocationResponse>>(this.allocationUrl, { params });
  }

  getMyAllocations(
    page: number,
    size: number,
    filters: MyAllocationFilters,
    sorts: AllocationSort[],
  ): Observable<PageResponse<AllocationResponse>> {
    let params = new HttpParams().set('page', page).set('size', size);

    if (filters.projectId !== null) {
      params = params.set('projectId', filters.projectId);
    }

    if (filters.skillId !== null) {
      params = params.set('skillId', filters.skillId);
    }

    if (filters.status !== null) {
      params = params.set('status', filters.status);
    }

    for (const sort of sorts) {
      params = params.append('sort', `${sort.field},${sort.order === 1 ? 'asc' : 'desc'}`);
    }

    return this.http.get<PageResponse<AllocationResponse>>(`${this.allocationUrl}/me`, { params });
  }

  getAllocationById(allocationId: number): Observable<AllocationResponse> {
    return this.http.get<AllocationResponse>(`${this.allocationUrl}/${allocationId}`);
  }

  getEmployees(includeInactive = true): Observable<EmployeeSummaryResponse[]> {
    const params = new HttpParams().set('includeInactive', includeInactive);

    return this.http.get<EmployeeSummaryResponse[]>(`${this.employeeUrl}/summary`, { params });
  }

  getProjects(allocationEligible = false): Observable<ProjectSummaryResponse[]> {
    const params = new HttpParams().set('allocationEligible', allocationEligible);

    return this.http.get<ProjectSummaryResponse[]>(`${this.projectUrl}/summary`, { params });
  }

  getSkills(): Observable<SkillResponse[]> {
    return this.http.get<SkillResponse[]>(this.skillUrl);
  }

  createAllocation(request: CreateAllocationRequest): Observable<AllocationResponse> {
    return this.http.post<AllocationResponse>(this.allocationUrl, request);
  }

  updateAllocation(
    allocationId: number,
    request: UpdateAllocationRequest,
  ): Observable<AllocationResponse> {
    return this.http.put<AllocationResponse>(`${this.allocationUrl}/${allocationId}`, request);
  }

  deleteAllocation(allocationId: number): Observable<void> {
    return this.http.delete<void>(`${this.allocationUrl}/${allocationId}`);
  }
}
