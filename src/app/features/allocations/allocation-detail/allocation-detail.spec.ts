import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AllocationDetail } from './allocation-detail';

describe('AllocationDetail', () => {
  let component: AllocationDetail;
  let fixture: ComponentFixture<AllocationDetail>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AllocationDetail],
    }).compileComponents();

    fixture = TestBed.createComponent(AllocationDetail);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
