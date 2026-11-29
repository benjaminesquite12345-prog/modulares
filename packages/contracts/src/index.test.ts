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

describe('componentes', () => {
  it('normaliza códigos y medidas opcionales sin inventar valores', async () => {
    const { componentInputSchema } = await import('./index');
    const r = componentInputSchema.parse({
      modularCode: '',
      manufacturingCode: 'ab-12',
      name: 'Pieza',
      categoryIds: ['7b0c1f8e-2f4e-4c1a-9d1e-0a6c3c5b2d11'],
      dimensions: { lengthMm: '1200.5', widthMm: '', heightMm: null },
    });
    expect(r.modularCode).toBeNull();
    expect(r.manufacturingCode).toBe('AB-12');
    expect(r.dimensions).toEqual({ lengthMm: 1200.5 });
    expect(componentInputSchema.safeParse({ name: 'X', categoryIds: [] }).success).toBe(false);
    expect(
      componentInputSchema.safeParse({ name: 'Pieza', categoryIds: ['7b0c1f8e-2f4e-4c1a-9d1e-0a6c3c5b2d11'], dimensions: { lengthMm: -1 } }).success,
    ).toBe(false);
  });
});
