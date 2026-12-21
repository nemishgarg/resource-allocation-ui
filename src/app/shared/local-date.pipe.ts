import { formatDate } from '@angular/common';
import { Inject, LOCALE_ID, Pipe, PipeTransform } from '@angular/core';

@Pipe({ name: 'localDate' })
export class LocalDatePipe implements PipeTransform {
  constructor(@Inject(LOCALE_ID) private readonly locale: string) {}

  transform(value: string | null | undefined): string | null {
    return value == null
      ? null
      : formatDate(`${value}T00:00:00Z`, 'dd MMM yyyy', this.locale, 'UTC');
  }
}
