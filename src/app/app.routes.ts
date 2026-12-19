import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./features/login/login').then((m) => m.Login),
  },
  {
    path: '',
    loadComponent: () => import('./layout/main-layout/main-layout').then((m) => m.MainLayout),
    canActivate: [authGuard],
    children: [
      {
        path: 'dashboard',
        loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard),
      },
      {
        path: 'employees/new',
        loadComponent: () =>
          import('./features/employees/employee-form/employee-form').then((m) => m.EmployeeForm),
      },
      {
        path: 'employees/:employeeId/edit',
        loadComponent: () =>
          import('./features/employees/employee-form/employee-form').then((m) => m.EmployeeForm),
      },
      {
        path: 'employees/:employeeId',
        loadComponent: () =>
          import('./features/employees/employee-detail/employee-detail').then(
            (m) => m.EmployeeDetail,
          ),
      },
      {
        path: 'employees',
        loadComponent: () => import('./features/employees/employees').then((m) => m.Employees),
      },
      {
        path: 'projects/new',
        loadComponent: () =>
          import('./features/projects/project-form/project-form').then((m) => m.ProjectForm),
      },
      {
        path: 'projects/:projectId/edit',
        loadComponent: () =>
          import('./features/projects/project-form/project-form').then((m) => m.ProjectForm),
      },
      {
        path: 'projects/:projectId',
        loadComponent: () =>
          import('./features/projects/project-detail/project-detail').then((m) => m.ProjectDetail),
      },
      {
        path: 'projects',
        loadComponent: () => import('./features/projects/projects').then((m) => m.Projects),
      },
      {
        path: 'allocations/new',
        loadComponent: () =>
          import('./features/allocations/allocation-form/allocation-form').then(
            (m) => m.AllocationForm,
          ),
      },
      {
        path: 'allocations/:allocationId/edit',
        loadComponent: () =>
          import('./features/allocations/allocation-form/allocation-form').then(
            (m) => m.AllocationForm,
          ),
      },
      {
        path: 'allocations/:allocationId',
        loadComponent: () =>
          import('./features/allocations/allocation-detail/allocation-detail').then(
            (m) => m.AllocationDetail,
          ),
      },
      {
        path: 'allocations',
        loadComponent: () =>
          import('./features/allocations/allocations').then((m) => m.Allocations),
      },
      {
        path: 'my-allocations',
        loadComponent: () =>
          import('./features/my-allocations/my-allocations').then((m) => m.MyAllocations),
      },
      {
        path: '',
        pathMatch: 'full',
        redirectTo: 'dashboard',
      },
    ],
  },
  {
    path: '**',
    redirectTo: 'login',
  },
];
