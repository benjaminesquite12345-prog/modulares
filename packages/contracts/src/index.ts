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
  /** Los modelos de SketchUp suelen pesar más: hasta 50 MB (límite por archivo del almacenamiento gratuito). */
  maxBytesByMime: { 'application/vnd.sketchup.skp': 50 * 1024 * 1024, 'model/gltf-binary': 50 * 1024 * 1024 } as Readonly<Record<string, number>>,
  /** Tope absoluto de una subida (el mayor de los anteriores). */
  uploadMaxBytes: 50 * 1024 * 1024,
  allowedMime: ['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'application/vnd.sketchup.skp', 'model/gltf-binary'] as readonly string[],
};

export interface MeResponse {
  user: { id: string; fullName: string; username: string; email: string; locale: Locale };
  membership: { id: string; companyId: string; companyName: string; isDemo: boolean; role: (typeof ROLE_CODES)[number] };
  permissions: string[];
}

/* ───────────── Fase 2 — Catálogos ───────────── */

export const CATALOG_STATUSES = ['ACTIVE', 'ARCHIVED'] as const;
export type CatalogStatus = (typeof CATALOG_STATUSES)[number];

/** Código administrable: letras, números, guion y guion bajo; se guarda en mayúsculas. */
const catalogCode = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[A-Za-z0-9_-]+$/)
    .transform((v) => v.toUpperCase());

const optionalText = z
  .string()
  .trim()
  .max(2000)
  .optional()
  .nullable()
  .transform((v) => (v ? v : null));

export const materialInputSchema = z.object({
  code: catalogCode(30),
  name: z.string().trim().min(2).max(150),
  description: optionalText,
});
export type MaterialInput = z.infer<typeof materialInputSchema>;

export const categoryInputSchema = z.object({
  code: catalogCode(20),
  name: z.string().trim().min(2).max(150),
  description: optionalText,
  parentId: z.uuid().nullable().optional().transform((v) => v ?? null),
  sortOrder: z.coerce.number().int().min(0).max(100000).default(0),
});
export type CategoryInput = z.infer<typeof categoryInputSchema>;

export const categoryProposalInputSchema = z.object({
  name: z.string().trim().min(2).max(150),
  description: optionalText,
  parentId: z.uuid().nullable().optional().transform((v) => v ?? null),
});
export type CategoryProposalInput = z.infer<typeof categoryProposalInputSchema>;

/** Al aprobar, el administrador fija el código y puede ajustar nombre y ubicación. */
export const categoryProposalApproveSchema = z.object({
  code: catalogCode(20),
  name: z.string().trim().min(2).max(150).optional(),
  parentId: z.uuid().nullable().optional(),
});

export const reviewNoteSchema = z.object({ note: z.string().trim().min(3).max(500) });

export const catalogListQuerySchema = z.object({
  status: z.enum([...CATALOG_STATUSES, 'ALL']).default('ACTIVE'),
  q: z.string().trim().max(100).optional(),
});

export interface MaterialView {
  id: string;
  code: string;
  name: string;
  description: string | null;
  status: CatalogStatus;
  updatedAt: string;
}

export interface CategoryView {
  id: string;
  parentId: string | null;
  code: string;
  name: string;
  description: string | null;
  sortOrder: number;
  status: CatalogStatus;
}

export interface CategoryProposalView {
  id: string;
  parentId: string | null;
  parentName: string | null;
  name: string;
  description: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  proposedBy: { id: string; fullName: string };
  reviewNote: string | null;
  createdCategoryId: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

/* ───── Componentes (Fase 2, Parte 2) ───── */

/** Medida en milímetros escrita por el administrador; no se aplica ninguna regla de fabricación aquí. */
const mm = z.preprocess(
  (v) => (v === '' || v === null ? undefined : v),
  z.coerce
    .number()
    .positive()
    .max(100000)
    .refine((v) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6, 'max2decimals')
    .optional(),
);

export const DIMENSION_KEYS = ['lengthMm', 'widthMm', 'heightMm', 'thicknessMm'] as const;
export type DimensionKey = (typeof DIMENSION_KEYS)[number];
export const dimensionsSchema = z
  .object({ lengthMm: mm, widthMm: mm, heightMm: mm, thicknessMm: mm })
  .transform((d) => Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined)) as Partial<Record<DimensionKey, number>>);
export type Dimensions = Partial<Record<DimensionKey, number>>;

const optionalCode = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .regex(/^[A-Za-z0-9._/-]*$/)
    .optional()
    .nullable()
    .transform((v) => (v ? v.toUpperCase() : null));

export const componentInputSchema = z.object({
  /** Vacío = se genera con el prefijo de la categoría principal y un correlativo. */
  modularCode: optionalCode(40),
  manufacturingCode: optionalCode(60),
  name: z.string().trim().min(2).max(200),
  description: optionalText,
  materialId: z.uuid().nullable().optional().transform((v) => v ?? null),
  /** La primera es la categoría principal. */
  categoryIds: z.array(z.uuid()).min(1).max(20).refine((a) => new Set(a).size === a.length, 'duplicated'),
  dimensions: dimensionsSchema.default({}),
});
export type ComponentInput = z.infer<typeof componentInputSchema>;

export const COMPONENT_FILE_TYPES = ['PHOTO', 'DRAWING', 'MODEL_3D'] as const;
export type ComponentFileType = (typeof COMPONENT_FILE_TYPES)[number];

/**
 * Tipos de archivo aceptados por clase. Modelo 3D: SketchUp (.skp), confirmado
 * por el cliente (Q-7). DWG/DXF de dibujos siguen pendientes.
 */
export const COMPONENT_FILE_MIME: Record<ComponentFileType, readonly string[]> = {
  PHOTO: ['image/png', 'image/jpeg', 'image/webp'],
  DRAWING: ['application/pdf', 'image/png', 'image/jpeg'],
  MODEL_3D: ['application/vnd.sketchup.skp', 'model/gltf-binary'],
};

export const componentFileLinkSchema = z.object({
  fileId: z.uuid(),
  fileType: z.enum(COMPONENT_FILE_TYPES),
  isPrimary: z.boolean().default(false),
  versionLabel: z.string().trim().max(40).optional().nullable().transform((v) => (v ? v : null)),
});

const flag = z.enum(['true', 'false']).optional().transform((v) => v === 'true');

/** Rango de medidas: «desde» y «hasta» en mm para cada medida (Documento 04 §5: búsqueda por dimensiones). */
export const DIMENSION_RANGE_KEYS = DIMENSION_KEYS.flatMap((k) => [`min_${k}`, `max_${k}`] as const);

export const componentListQuerySchema = catalogListQuerySchema.extend({
  categoryId: z.uuid().optional(),
  materialId: z.uuid().optional(),
  familyId: z.uuid().optional(),
  /** Solo mis favoritos. */
  favorites: flag,
  /** Solo los que tienen fotografía (imagen de referencia). */
  hasPhoto: flag,
  ...(Object.fromEntries(DIMENSION_KEYS.flatMap((k) => [[`min_${k}`, mm], [`max_${k}`, mm]])) as Record<`${'min' | 'max'}_${DimensionKey}`, typeof mm>),
});
export type ComponentListQuery = z.infer<typeof componentListQuerySchema>;

export const MAX_COMPARE = 4;
export const compareQuerySchema = z.object({
  ids: z
    .string()
    .transform((v) => v.split(',').map((x) => x.trim()).filter(Boolean))
    .pipe(z.array(z.uuid()).min(2).max(MAX_COMPARE).refine((a) => new Set(a).size === a.length, 'duplicated')),
});

export interface ComponentSummary {
  id: string;
  modularCode: string;
  manufacturingCode: string | null;
  name: string;
  status: CatalogStatus;
  material: { id: string; code: string; name: string } | null;
  categories: Array<{ id: string; code: string; name: string; isPrimary: boolean }>;
  dimensions: Dimensions;
  /** En la lista personal de favoritos de quien consulta. */
  isFavorite: boolean;
  /** URL temporal de la foto principal (imagen de referencia), si la hay. */
  thumbnailUrl: string | null;
}

export interface ComponentFileView {
  id: string;
  fileId: string;
  fileType: ComponentFileType;
  isPrimary: boolean;
  versionLabel: string | null;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface ComponentDetail extends ComponentSummary {
  description: string | null;
  files: ComponentFileView[];
  /** Precio de referencia: llega en la Fase 4. Siempre null por ahora. */
  referencePrice: null;
  createdAt: string;
  updatedAt: string;
}

/* ───── Familias, compatibilidades y solicitudes (Fase 2, Parte 3) ───── */

/**
 * Familias iniciales que menciona el Documento 03 §5. Solo son sugerencias de
 * nombre: el administrador las crea y escribe su código.
 */
export const INITIAL_FAMILY_NAMES = ['Recepciones', 'Estaciones de trabajo', 'Credenzas', 'Libreros', 'Archiveros', 'Lockers'] as const;

export const familyInputSchema = z.object({
  code: catalogCode(20),
  name: z.string().trim().min(2).max(150),
  description: optionalText,
});
export type FamilyInput = z.infer<typeof familyInputSchema>;

export interface FamilyView {
  id: string;
  code: string;
  name: string;
  description: string | null;
  status: CatalogStatus;
  /** Componentes activos marcados como compatibles. */
  componentCount: number;
  updatedAt: string;
}

export const compatibilityInputSchema = z.object({ familyId: z.uuid() });

export interface CompatibilityView {
  id: string;
  family: { id: string; code: string; name: string; status: CatalogStatus };
  createdBy: { id: string; fullName: string };
  createdAt: string;
}

export const REQUEST_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type RequestStatus = (typeof REQUEST_STATUSES)[number];

export const componentRequestInputSchema = z.object({
  name: z.string().trim().min(2).max(200),
  description: optionalText,
  proposedMaterialId: z.uuid().nullable().optional().transform((v) => v ?? null),
  dimensions: dimensionsSchema.default({}),
});
export type ComponentRequestInput = z.infer<typeof componentRequestInputSchema>;

export interface ComponentRequestView {
  id: string;
  name: string;
  description: string | null;
  proposedMaterial: { id: string; code: string; name: string } | null;
  dimensions: Dimensions;
  status: RequestStatus;
  requestedBy: { id: string; fullName: string };
  reviewNote: string | null;
  createdComponent: { id: string; modularCode: string } | null;
  createdAt: string;
  reviewedAt: string | null;
}

/** Un componente en el comparador (hasta 4). Sin precio hasta la Fase 4. */
export interface ComparedComponent extends ComponentSummary {
  description: string | null;
  families: Array<{ id: string; code: string; name: string }>;
  referencePrice: null;
}

/* ───── Módulos (Fase 3, Parte 1) ───── */

export const MODULE_FILE_TYPES = ['IMAGE', 'DRAWING', 'MODEL_3D'] as const;
export type ModuleFileType = (typeof MODULE_FILE_TYPES)[number];
export const MODULE_FILE_MIME: Record<ModuleFileType, readonly string[]> = {
  IMAGE: ['image/png', 'image/jpeg', 'image/webp'],
  DRAWING: ['application/pdf', 'image/png', 'image/jpeg'],
  /** SketchUp (original) y GLB (vista 3D en el navegador, Fase 3 Parte 4). */
  MODEL_3D: ['application/vnd.sketchup.skp', 'model/gltf-binary'],
};

/** Cantidad escrita por el administrador: positiva, hasta 3 decimales. */
const quantity = z.coerce
  .number()
  .positive()
  .max(100000)
  .refine((v) => Math.abs(Math.round(v * 1000) - v * 1000) < 1e-6, 'max3decimals');

export const moduleBomLineSchema = z.object({
  componentId: z.uuid(),
  quantity,
  isAccessory: z.boolean().default(false),
});

/** Contenido de una versión: medidas generales, puestos y desglose. */
export const moduleVersionInputSchema = z.object({
  dimensions: dimensionsSchema.default({}),
  seatCount: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.number().int().min(0).max(1000).optional()).transform((v) => v ?? null),
  versionLabel: z.string().trim().max(40).optional().nullable().transform((v) => (v ? v : null)),
  changeNote: z.string().trim().max(500).optional().nullable().transform((v) => (v ? v : null)),
  components: z
    .array(moduleBomLineSchema)
    .min(1)
    .max(200)
    .refine((a) => new Set(a.map((l) => l.componentId)).size === a.length, 'duplicated'),
});
export type ModuleVersionInput = z.infer<typeof moduleVersionInputSchema>;

export const moduleInfoSchema = z.object({
  /** Vacío = se genera MOD-0001, MOD-0002… (Q-10). */
  moduleCode: optionalCode(40),
  name: z.string().trim().min(2).max(200),
  familyId: z.uuid().nullable().optional().transform((v) => v ?? null),
  description: optionalText,
});
export type ModuleInfo = z.infer<typeof moduleInfoSchema>;

export const moduleCreateSchema = moduleInfoSchema.extend({ version: moduleVersionInputSchema });
export type ModuleCreateInput = z.infer<typeof moduleCreateSchema>;

export const moduleListQuerySchema = z.object({
  /** MINE: mis borradores (privados y enviados); PENDING: enviados a aprobación. */
  status: z.enum(['PUBLISHED', 'ARCHIVED', 'ALL', 'MINE', 'PENDING']).default('PUBLISHED'),
  q: z.string().trim().max(100).optional(),
  familyId: z.uuid().optional(),
});

export const moduleFileLinkSchema = z.object({ fileId: z.uuid(), fileType: z.enum(MODULE_FILE_TYPES) });

export type ModuleStatus = 'PUBLISHED' | 'ARCHIVED' | 'PRIVATE' | 'PENDING' | 'MERGED' | 'DISCARDED';

/** Borrador del diseñador: datos y contenido; el código oficial lo pone el administrador al aprobar. */
export const moduleDraftSchema = z.object({
  name: z.string().trim().min(2).max(200),
  familyId: z.uuid().nullable().optional().transform((v) => v ?? null),
  description: optionalText,
  version: moduleVersionInputSchema,
});
export type ModuleDraftInput = z.infer<typeof moduleDraftSchema>;

/** Aprobar un borrador como módulo oficial nuevo o como versión nueva del módulo del que se duplicó. */
export const moduleApproveSchema = z.discriminatedUnion('as', [
  z.object({ as: z.literal('NEW_MODULE'), moduleCode: optionalCode(40) }),
  z.object({ as: z.literal('NEW_VERSION') }),
]);
export type ModuleApproveInput = z.infer<typeof moduleApproveSchema>;

export interface ModuleSummary {
  id: string;
  /** Versión mostrada (la vigente en listas). */
  versionId: string;
  /** Nulo en borradores. */
  moduleCode: string | null;
  name: string;
  family: { id: string; code: string; name: string } | null;
  publicationStatus: ModuleStatus;
  versionNumber: number;
  dimensions: Dimensions;
  seatCount: number | null;
  componentCount: number;
  thumbnailUrl: string | null;
  /** Precio: llega en la Fase 4. */
  price: null;
  /** Autor del borrador (en módulos oficiales, quien lo creó). */
  createdBy: { id: string; fullName: string };
}

export interface ModuleBomLine {
  component: { id: string; modularCode: string; name: string; status: CatalogStatus; material: { code: string; name: string } | null; dimensions: Dimensions };
  quantity: number;
  isAccessory: boolean;
}

export interface ModuleVersionInfo {
  id: string;
  versionNumber: number;
  versionLabel: string | null;
  changeNote: string | null;
  approvedBy: string | null;
  approvedAt: string | null;
}

export interface ModuleDetail extends ModuleSummary {
  description: string | null;
  /** Versión mostrada (la vigente salvo que se pida otra). */
  version: ModuleVersionInfo;
  isCurrentVersion: boolean;
  components: ModuleBomLine[];
  /** Materiales que usan sus componentes, sin repetir. */
  materials: Array<{ code: string; name: string }>;
  files: Array<{ id: string; fileType: ModuleFileType; originalName: string; mimeType: string; sizeBytes: number }>;
  versions: ModuleVersionInfo[];
  /** Módulo oficial y versión de los que se duplicó este borrador. */
  source: { moduleId: string; moduleCode: string | null; name: string; versionNumber: number } | null;
  reviewNote: string | null;
}

/* ───────────── Fase 3 — Configuraciones completas ───────────── */

/** Distribuciones iniciales permitidas (Documento 04 §6): enfrentadas e isla. Sin L, U ni lineales. */
export const ARRANGEMENT_TYPES = ['FACING', 'ISLAND'] as const;
export type ArrangementType = (typeof ARRANGEMENT_TYPES)[number];
export const TEST_CONFIGURATION_DAYS = 30;

export const configurationVersionInputSchema = z.object({
  dimensions: dimensionsSchema.default({}),
  seatCount: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.number().int().min(0).max(1000).optional()).transform((v) => v ?? null),
  versionLabel: z.string().trim().max(40).optional().nullable().transform((v) => (v ? v : null)),
  changeNote: z.string().trim().max(500).optional().nullable().transform((v) => (v ? v : null)),
  /** Versiones concretas (aprobadas) de módulos y cuántas veces se usan. */
  modules: z
    .array(z.object({ moduleVersionId: z.uuid(), quantity: z.coerce.number().int().min(1).max(1000) }))
    .min(1)
    .max(100)
    .refine((a) => new Set(a.map((l) => l.moduleVersionId)).size === a.length, 'duplicated'),
  /** Componentes directos que no pertenecen a un módulo. */
  components: z
    .array(z.object({ componentId: z.uuid(), quantity }))
    .max(200)
    .default([])
    .refine((a) => new Set(a.map((l) => l.componentId)).size === a.length, 'duplicated'),
});
export type ConfigurationVersionInput = z.infer<typeof configurationVersionInputSchema>;

export const configurationInfoSchema = z.object({
  /** Vacío = se genera CONF-0001, CONF-0002… */
  configurationCode: optionalCode(40),
  name: z.string().trim().min(2).max(200),
  familyId: z.uuid().nullable().optional().transform((v) => v ?? null),
  arrangementType: z.enum(ARRANGEMENT_TYPES),
  description: optionalText,
});
export type ConfigurationInfo = z.infer<typeof configurationInfoSchema>;

export const configurationCreateSchema = configurationInfoSchema.extend({ version: configurationVersionInputSchema });
export type ConfigurationCreateInput = z.infer<typeof configurationCreateSchema>;

/** Borrador privado o prueba del diseñador (sin código). */
export const configurationDraftSchema = z.object({
  name: z.string().trim().min(2).max(200),
  familyId: z.uuid().nullable().optional().transform((v) => v ?? null),
  arrangementType: z.enum(ARRANGEMENT_TYPES),
  description: optionalText,
  version: configurationVersionInputSchema,
});
export type ConfigurationDraftInput = z.infer<typeof configurationDraftSchema>;

export const configurationNewDraftSchema = configurationDraftSchema.extend({ kind: z.enum(['PRIVATE', 'TEST']) });
export type ConfigurationNewDraftInput = z.infer<typeof configurationNewDraftSchema>;

export const configurationDuplicateSchema = z.object({ kind: z.enum(['PRIVATE', 'TEST']) });

export const configurationApproveSchema = z.discriminatedUnion('as', [
  z.object({ as: z.literal('NEW_CONFIGURATION'), configurationCode: optionalCode(40) }),
  z.object({ as: z.literal('NEW_VERSION') }),
]);
export type ConfigurationApproveInput = z.infer<typeof configurationApproveSchema>;

export const configurationListQuerySchema = z.object({
  /** MINE: mis borradores; TESTS: mis pruebas; PENDING: enviados a aprobación. */
  status: z.enum(['PUBLISHED', 'ARCHIVED', 'ALL', 'MINE', 'TESTS', 'PENDING']).default('PUBLISHED'),
  q: z.string().trim().max(100).optional(),
  familyId: z.uuid().optional(),
  arrangementType: z.enum(ARRANGEMENT_TYPES).optional(),
});

export type ConfigurationStatus = 'PUBLISHED' | 'ARCHIVED' | 'PRIVATE' | 'PENDING' | 'MERGED' | 'DISCARDED' | 'TEST';

export interface ConfigurationSummary {
  id: string;
  configurationCode: string | null;
  name: string;
  family: { id: string; code: string; name: string } | null;
  arrangementType: ArrangementType;
  publicationStatus: ConfigurationStatus;
  versionNumber: number;
  dimensions: Dimensions;
  seatCount: number | null;
  /** Total de módulos (suma de cantidades). */
  moduleCount: number;
  thumbnailUrl: string | null;
  price: null;
  createdBy: { id: string; fullName: string };
  /** Solo pruebas. */
  expiresAt: string | null;
  expired: boolean;
  publishedFromTest: boolean;
}

export interface ConfigurationModuleLine {
  module: { id: string; moduleCode: string | null; name: string; publicationStatus: ModuleStatus };
  moduleVersionId: string;
  versionNumber: number;
  /** Si existe una versión aprobada más reciente del módulo. */
  newerVersion: number | null;
  dimensions: Dimensions;
  seatCount: number | null;
  quantity: number;
}

export interface ConfigurationBomTotal {
  component: ModuleBomLine['component'];
  /** Cantidad total = Σ (cantidad en el módulo × módulos) + componentes directos. Solo suma lo registrado. */
  quantity: number;
  fromModules: number;
  direct: number;
  isAccessory: boolean;
}

export interface ConfigurationDetail extends ConfigurationSummary {
  description: string | null;
  version: ModuleVersionInfo;
  isCurrentVersion: boolean;
  modules: ConfigurationModuleLine[];
  components: Array<{ component: ModuleBomLine['component']; quantity: number }>;
  bom: ConfigurationBomTotal[];
  materials: Array<{ code: string; name: string }>;
  files: Array<{ id: string; fileType: ModuleFileType; originalName: string; mimeType: string; sizeBytes: number }>;
  versions: ModuleVersionInfo[];
  source: { configurationId: string; configurationCode: string | null; name: string; versionNumber: number } | null;
  reviewNote: string | null;
}

export interface NotificationItem {
  id: string;
  notificationType: string;
  title: string;
  body: string | null;
  entityType: string | null;
  entityId: string | null;
  readAt: string | null;
  createdAt: string;
}
