import type { ZodType } from 'zod';
import { Errors } from './errors';

/** Valida y normaliza la entrada con el contrato compartido. */
export function parse<T>(schema: ZodType<T>, input: unknown): T {
  const r = schema.safeParse(input);
  if (!r.success) {
    throw Errors.validation(r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  }
  return r.data;
}
