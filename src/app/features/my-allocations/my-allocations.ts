import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-my-allocations',
  imports: [],
  templateUrl: './my-allocations.html',
  styleUrl: './my-allocations.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MyAllocations {}
