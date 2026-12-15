import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';

import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';

interface NavigationItem {
  label: string;
  icon: string;
  route: string;
}

@Component({
  selector: 'app-sidebar',
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Sidebar {
  private readonly authService = inject(AuthService);

  readonly mobileOpen = input(false);
  readonly navigate = output<void>();

  readonly menuItems = computed<NavigationItem[]>(() => {
    const isManagement = this.authService.isAdmin() || this.authService.isManager();

    const items: NavigationItem[] = [];

    if (isManagement) {
      items.push({
        label: 'Dashboard',
        icon: 'pi pi-chart-bar',
        route: '/dashboard',
      });
    }

    items.push(
      {
        label: 'Employees',
        icon: 'pi pi-users',
        route: '/employees',
      },
      {
        label: 'Projects',
        icon: 'pi pi-briefcase',
        route: '/projects',
      },
    );

    if (isManagement) {
      items.push({
        label: 'Allocations',
        icon: 'pi pi-calendar',
        route: '/allocations',
      });
    }

    items.push({
      label: 'My Allocations',
      icon: 'pi pi-user',
      route: '/my-allocations',
    });

    return items;
  });
}
