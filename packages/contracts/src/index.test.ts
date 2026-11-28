import { describe, expect, it } from 'vitest';
import { passwordSchema, registerSchema } from './index';

describe('contratos', () => {
  it('normaliza usuario y correo', () => {
    const r = registerSchema.parse({
      companySlug: 'Demo', fullName: ' Ana López ', username: 'Ana.Lopez', email: 'ANA@Example.com', password: 'clave-segura-1',
    });
    expect(r.username).toBe('ana.lopez');
    expect(r.email).toBe('ana@example.com');
    expect(r.companySlug).toBe('demo');
    expect(r.phone).toBeUndefined();
  });

  it('rechaza contraseñas débiles', () => {
    expect(passwordSchema.safeParse('corta1').success).toBe(false);
    expect(passwordSchema.safeParse('sinnumerosaqui').success).toBe(false);
    expect(passwordSchema.safeParse('1234567890').success).toBe(false);
    expect(passwordSchema.safeParse('valida-clave-9').success).toBe(true);
  });
});
