import { z } from 'zod';
import { ROLE_CODES } from '@modulares/permissions';

/** Contratos compartidos entre API y web. Toda entrada se valida en el servidor. */

export const LOCALES = ['es', 'en'] as const;

export type Locale = (typeof LOCALES)[number];

export const passwordSchema = z
  .string()
  .min(10, 'password.min')
  .max(128, 'password.max')
  .regex(/[A-Za-zÁÉÍÓÚáéíóúÑñ]/, 'password.letter')
  .regex(/\d/, 'password.digit');

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(40)
  .regex(/^[a-z0-9._-]+$/, 'username.format');

export const registerSchema = z.object({
  companySlug: z.string().trim().toLowerCase().min(2).max(60),
  fullName: z.string().trim().min(2).max(150),
  username: usernameSchema,
  email: z.email().trim().toLowerCase().max(254),
  password: passwordSchema,
  phone: z
    .string()
    .trim()
    .max(30)
    .regex(/^[+0-9 ()-]*$/, 'phone.format')
    .optional()
    .transform((v) => (v ? v : undefined)),
  locale: z.enum(['es', 'en']).default('es'),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  identifier: z.string().trim().toLowerCase().min(3).max(254),
  password: z.string().min(1).max(128),
  /** Solo necesario si el usuario pertenece a varias empresas. */
  companySlug: z.string().trim().toLowerCase().min(2).max(60).optional(),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const twoFactorVerifySchema = z.object({
  challengeId: z.uuid(),
  code: z.string().regex(/^\d{6}$/),
});

export const emailTokenSchema = z.object({ token: z.string().min(20).max(200) });

export const forgotPasswordSchema = z.object({ email: z.email().trim().toLowerCase() });

export const resetPasswordSchema = z.object({
  token: z.string().min(20).max(200),
  password: passwordSchema,
});

export const roleCodeSchema = z.enum(ROLE_CODES);

export const approveMembershipSchema = z.object({ role: roleCodeSchema });
export const changeRoleSchema = z.object({ role: roleCodeSchema });
export const reasonSchema = z.object({ reason: z.string().trim().max(500).optional() });

export const MEMBERSHIP_STATUSES = ['PENDING', 'ACTIVE', 'BLOCKED', 'DEACTIVATED', 'REJECTED'] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

export const USER_STATUSES = ['ACTIVE', 'BLOCKED'] as const;

export const DATE_FORMATS = ['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'] as const;

export const companySettingsSchema = z.object({
  tradeName: z.string().trim().min(2).max(150),
  defaultLocale: z.enum(LOCALES),
  timezone: z.string().trim().min(3).max(64),
  dateFormat: z.enum(DATE_FORMATS),
  defaultCurrency: z.string().regex(/^[A-Z]{3}$/),
});
export type CompanySettingsInput = z.infer<typeof companySettingsSchema>;

export const auditQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(200).default(50),
  before: z.iso.datetime().optional(),
  action: z.string().max(100).optional(),
});

/** Límites de archivos de la Fase 1 (configurables más adelante por plan). */
export const FILE_LIMITS = {
  maxBytes: 20 * 1024 * 1024,
  allowedMime: ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'] as readonly string[],
};

export interface MeResponse {
  user: { id: string; fullName: string; username: string; email: string; locale: Locale };
  membership: { id: string; companyId: string; companyName: string; isDemo: boolean; role: (typeof ROLE_CODES)[number] };
  permissions: string[];
}
