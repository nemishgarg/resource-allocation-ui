import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../enviroments/environment';

import {
  DashboardOverviewResponse,
  EmployeeUtilizationResponse,
  ProjectStaffingStatusResponse,
  StaffingGapResponse,
  UpcomingStaffingRiskResponse,
} from './dashboard.models';

@Injectable({
  providedIn: 'root',
})
export class DashboardApiService {
  private readonly http = inject(HttpClient);

  private readonly apiUrl = `${environment.apiUrl}/dashboard`;

  getOverview(evaluationDate?: string): Observable<DashboardOverviewResponse> {
    const params = this.createDateParams(evaluationDate);

    return this.http.get<DashboardOverviewResponse>(`${this.apiUrl}/overview`, { params });
  }

  getUtilization(evaluationDate?: string): Observable<EmployeeUtilizationResponse[]> {
    const params = this.createDateParams(evaluationDate);

    return this.http.get<EmployeeUtilizationResponse[]>(`${this.apiUrl}/utilization`, { params });
  }

  getStaffingGaps(
    evaluationDate?: string,
    projectId?: number,
    includeZeroGaps = false,
  ): Observable<StaffingGapResponse[]> {
    let params = this.createDateParams(evaluationDate);

    if (projectId != null) {
      params = params.set('projectId', projectId);
    }

    if (includeZeroGaps) {
      params = params.set('includeZeroGaps', true);
    }

    return this.http.get<StaffingGapResponse[]>(`${this.apiUrl}/staffing-gaps`, { params });
  }

  getProjectStatus(evaluationDate?: string): Observable<ProjectStaffingStatusResponse[]> {
    const params = this.createDateParams(evaluationDate);

    return this.http.get<ProjectStaffingStatusResponse[]>(`${this.apiUrl}/project-status`, {
      params,
    });
  }

  getUpcomingStaffingRisks(
    horizonDays = 90,
    projectId?: number,
  ): Observable<UpcomingStaffingRiskResponse[]> {
    let params = new HttpParams().set('horizonDays', horizonDays);

    if (projectId != null) {
      params = params.set('projectId', projectId);
    }

    return this.http.get<UpcomingStaffingRiskResponse[]>(`${this.apiUrl}/upcoming-risks`, {
      params,
    });
  }

  private createDateParams(evaluationDate?: string): HttpParams {
    let params = new HttpParams();

    if (evaluationDate) {
      params = params.set('evaluationDate', evaluationDate);
    }

    return params;
  }
}
