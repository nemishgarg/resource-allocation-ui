import { ComponentFixture, TestBed } from '@angular/core/testing';

import { EmployeeRolesDialog } from './employee-roles-dialog';

describe('EmployeeRolesDialog', () => {
  let component: EmployeeRolesDialog;
  let fixture: ComponentFixture<EmployeeRolesDialog>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [EmployeeRolesDialog],
    }).compileComponents();

    fixture = TestBed.createComponent(EmployeeRolesDialog);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
