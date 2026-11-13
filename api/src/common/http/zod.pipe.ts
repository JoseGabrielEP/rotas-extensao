import { Body, type PipeTransform } from '@nestjs/common';
import type { ZodType } from 'zod';

export class ZodPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}
  transform(value: unknown): T {
    // parse lança ZodError, convertido em 400 pelo HttpErrorFilter
    return this.schema.parse(value);
  }
}

/** `@ZBody(schema)` — corpo validado e tipado. */
export const ZBody = <T>(schema: ZodType<T>) => Body(new ZodPipe(schema));
