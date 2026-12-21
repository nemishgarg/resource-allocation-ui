import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';

import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';

import { MessageService } from 'primeng/api';
import { ButtonModule } from 'primeng/button';
import { CheckboxModule } from 'primeng/checkbox';
import { DialogModule } from 'primeng/dialog';
import { InputTextModule } from 'primeng/inputtext';
import { MessageModule } from 'primeng/message';

import { AuthService } from '../../../core/auth/auth.service';
import { CurrentUserService } from '../../../core/auth/current-user.service';
import { UserRole } from '../../../core/auth/auth.models';

import { EmployeeApiService } from '../employee-api.service';
import { EmployeeRolesResponse } from '../employee.models';

@Component({
  selector: 'app-employee-roles-dialog',
  imports: [
    FormsModule,
    ButtonModule,
    CheckboxModule,
    DialogModule,
    InputTextModule,
    MessageModule,
  ],
  templateUrl: './employee-roles-dialog.html',
  styleUrl: './employee-roles-dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EmployeeRolesDialog implements OnInit {
  private readonly employeeApi = inject(EmployeeApiService);
  private readonly authService = inject(AuthService);
  private readonly currentUserService = inject(CurrentUserService);
  private readonly messageService = inject(MessageService);

  readonly employeeId = input.required<number>();
  readonly employeeName = input.required<string>();

  readonly closed = output<void>();
  readonly rolesUpdated = output<EmployeeRolesResponse>();

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly visible = signal(true);
  readonly errorMessage = signal<string | null>(null);

  readonly selectedRoles = signal<UserRole[]>(['EMPLOYEE']);
  readonly originalRoles = signal<UserRole[]>([]);
  readonly confirmationText = signal('');

  readonly isSelf = computed(() => this.currentUserService.employeeId() === this.employeeId());

  readonly isSelfDemotion = computed(
    () =>
      this.isSelf() &&
      this.originalRoles().includes('ADMIN') &&
      !this.selectedRoles().includes('ADMIN'),
  );

  readonly hasChanges = computed(() => {
    const original = [...this.originalRoles()].sort();
    const selected = [...this.selectedRoles()].sort();

    return JSON.stringify(original) !== JSON.stringify(selected);
  });

  readonly canSave = computed(() => {
    if (this.loading() || this.saving() || !this.hasChanges()) {
      return false;
    }

    if (this.isSelfDemotion()) {
      return this.confirmationText() === 'REMOVE MY ADMIN ACCESS';
    }

    return true;
  });

  readonly addedRoles = computed(() =>
    this.selectedRoles().filter((role) => !this.originalRoles().includes(role)),
  );

  readonly removedRoles = computed(() =>
    this.originalRoles().filter((role) => !this.selectedRoles().includes(role)),
  );

  ngOnInit(): void {
    this.loadRoles();
  }

  loadRoles(): void {
    this.loading.set(true);
    this.errorMessage.set(null);

    this.employeeApi
      .getEmployeeRoles(this.employeeId())
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (response) => {
          this.originalRoles.set(response.roles);
          this.selectedRoles.set([...response.roles]);
        },

        error: () => {
          this.errorMessage.set('Unable to load employee roles. Please try again.');
        },
      });
  }

  toggleRole(role: 'MANAGER' | 'ADMIN'): void {
    if (this.loading() || this.saving()) {
      return;
    }

    const current = this.selectedRoles();

    if (current.includes(role)) {
      this.selectedRoles.set(current.filter((item) => item !== role));
    } else {
      this.selectedRoles.set([...current, role]);
    }

    this.confirmationText.set('');
  }

  save(): void {
    if (!this.canSave()) {
      return;
    }

    this.saving.set(true);

    this.employeeApi
      .updateEmployeeRoles(this.employeeId(), {
        roles: this.selectedRoles(),
        confirmSelfDemotion: this.isSelfDemotion(),
      })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: (response) => {
          if (this.isSelf()) {
            this.authService.updateCurrentUserRoles(response.roles);
          }

          this.messageService.add({
            severity: 'success',
            summary: 'Roles Updated',
            detail: 'Employee roles updated successfully.',
            life: 4000,
          });

          this.rolesUpdated.emit(response);
          this.closeAfterSuccess();
        },

        error: (error) => {
          this.messageService.add({
            severity: 'error',
            summary: 'Role Update Failed',
            detail: error.error?.message || 'Unable to update employee roles.',
            life: 5000,
          });
        },
      });
  }

  close(): void {
    if (this.saving()) {
      return;
    }

    this.visible.set(false);
    this.closed.emit();
  }

  onVisibleChange(visible: boolean): void {
    if (!visible) {
      this.close();
    }
  }

  private closeAfterSuccess(): void {
    this.visible.set(false);
    this.closed.emit();
  }
}
