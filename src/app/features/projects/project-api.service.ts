import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../enviroments/environment';

import {
  PageResponse,
  ProjectListResponse,
  ProjectListingFilters,
  ProjectListingSort,
} from './project.models';

import {
  CreateProjectRequest,
  ProjectDetailResponse,
  SkillResponse,
  UpdateProjectRequest,
} from './project-form/project-form.models';

import { EmployeeSummaryResponse } from '../employees/employee.models';

@Injectable({
  providedIn: 'root',
})
export class ProjectApiService {
  private readonly http = inject(HttpClient);

  private readonly projectUrl = `${environment.apiUrl}/projects`;
  private readonly employeeUrl = `${environment.apiUrl}/employees`;
  private readonly skillUrl = `${environment.apiUrl}/skills`;

  getProjects(
    page: number,
    size: number,
    filters?: ProjectListingFilters,
    sorts: ProjectListingSort[] = [],
  ): Observable<PageResponse<ProjectListResponse>> {
    let params = new HttpParams().set('page', page).set('size', size);

    if (filters) {
      const search = filters.search.trim();

      if (search) {
        params = params.set('search', search);
      }

      if (filters.ownerId !== null) {
        params = params.set('ownerId', filters.ownerId);
      }

      if (filters.status !== null) {
        params = params.set('status', filters.status);
      }
    }

    for (const sort of sorts) {
      params = params.append('sort', `${sort.field},${sort.order === 1 ? 'asc' : 'desc'}`);
    }

    return this.http.get<PageResponse<ProjectListResponse>>(this.projectUrl, { params });
  }

  getProjectById(projectId: number): Observable<ProjectDetailResponse> {
    return this.http.get<ProjectDetailResponse>(`${this.projectUrl}/${projectId}`);
  }

  getEligibleOwners(): Observable<EmployeeSummaryResponse[]> {
    const params = new HttpParams().set('managerOrAdminOnly', true);

    return this.http.get<EmployeeSummaryResponse[]>(`${this.employeeUrl}/summary`, { params });
  }

  getOwnerFilterOptions(): Observable<EmployeeSummaryResponse[]> {
    const params = new HttpParams().set('includeInactive', true);

    return this.http.get<EmployeeSummaryResponse[]>(`${this.employeeUrl}/summary`, { params });
  }

  getSkills(): Observable<SkillResponse[]> {
    return this.http.get<SkillResponse[]>(this.skillUrl);
  }

  createProject(request: CreateProjectRequest): Observable<ProjectDetailResponse> {
    return this.http.post<ProjectDetailResponse>(this.projectUrl, request);
  }

  updateProject(
    projectId: number,
    request: UpdateProjectRequest,
  ): Observable<ProjectDetailResponse> {
    return this.http.put<ProjectDetailResponse>(`${this.projectUrl}/${projectId}`, request);
  }
}
