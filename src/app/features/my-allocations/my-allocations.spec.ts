import { ComponentFixture, TestBed } from '@angular/core/testing';

import { MyAllocations } from './my-allocations';

describe('MyAllocations', () => {
  let component: MyAllocations;
  let fixture: ComponentFixture<MyAllocations>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [MyAllocations],
    }).compileComponents();

    fixture = TestBed.createComponent(MyAllocations);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
