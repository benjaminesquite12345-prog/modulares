import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  boolean,
  customType,
  index,
  inet,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
  bigint,
} from 'drizzle-orm/pg-core';

/*
 * Esquema de la Fase 1 (Documento 03 §3, §9, §11 + huecos H-1 del informe de Fase 0).
 * Reglas: UUID como clave, company_id en datos de empresa, sin borrado físico
 * desde la aplicación (el rol de aplicación no tiene DELETE), auditoría inmutable.
 */

const id = () => uuid('id').primaryKey().default(sql`gen_random_uuid()`);
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp('updated_at', { withTimezone: true });

export const companies = pgTable('companies', {
  id: id(),
  slug: varchar('slug', { length: 60 }).notNull().unique(),
  legalName: varchar('legal_name', { length: 200 }),
  tradeName: varchar('trade_name', { length: 150 }).notNull(),
  taxIdentifier: varchar('tax_identifier', { length: 50 }),
  countryCode: varchar('country_code', { length: 2 }),
  defaultCurrency: varchar('default_currency', { length: 3 }).notNull().default('GTQ'),
  defaultLocale: varchar('default_locale', { length: 5 }).notNull().default('es'),
  timezone: varchar('timezone', { length: 64 }).notNull().default('America/Guatemala'),
  dateFormat: varchar('date_format', { length: 20 }).notNull().default('DD/MM/YYYY'),
  status: varchar('status', { length: 20 }).notNull().default('ACTIVE'),
  /** Empresas de demostración: aisladas y marcadas; nunca datos reales. */
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  updatedBy: uuid('updated_by'),
});

export const companySettings = pgTable(
  'company_settings',
  {
    id: id(),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    settingKey: varchar('setting_key', { length: 100 }).notNull(),
    settingValue: jsonb('setting_value').notNull(),
    updatedBy: uuid('updated_by'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('company_settings_company_key_uq').on(t.companyId, t.settingKey)],
);

export const users = pgTable(
  'users',
  {
    id: id(),
    fullName: varchar('full_name', { length: 150 }).notNull(),
    username: varchar('username', { length: 40 }).notNull(),
    email: varchar('email', { length: 254 }).notNull(),
    passwordHash: text('password_hash').notNull(),
    phone: varchar('phone', { length: 30 }),
    photoFileId: uuid('photo_file_id'),
    locale: varchar('locale', { length: 5 }).notNull().default('es'),
    /** Estado global de la cuenta (distinto del acceso a una empresa). */
    status: varchar('status', { length: 20 }).notNull().default('ACTIVE'),
    emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    failedLoginCount: integer('failed_login_count').notNull().default(0),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('users_email_lower_uq').on(sql`lower(${t.email})`),
    uniqueIndex('users_username_lower_uq').on(sql`lower(${t.username})`),
  ],
);

export const companyMemberships = pgTable(
  'company_memberships',
  {
    id: id(),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
    /** PENDING | ACTIVE | BLOCKED | DEACTIVATED | REJECTED */
    status: varchar('status', { length: 20 }).notNull().default('PENDING'),
    statusReason: varchar('status_reason', { length: 500 }),
    joinedAt: timestamp('joined_at', { withTimezone: true }),
    approvedBy: uuid('approved_by'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    invitedBy: uuid('invited_by'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('memberships_company_user_uq').on(t.companyId, t.userId),
    index('memberships_company_status_idx').on(t.companyId, t.status),
  ],
);

export const roles = pgTable(
  'roles',
  {
    id: id(),
    companyId: uuid('company_id').references(() => companies.id, { onDelete: 'restrict' }),
    code: varchar('code', { length: 40 }).notNull(),
    name: varchar('name', { length: 100 }).notNull(),
    description: text('description'),
    isSystemRole: boolean('is_system_role').notNull().default(false),
  },
  (t) => [
    uniqueIndex('roles_system_code_uq').on(t.code).where(sql`${t.companyId} IS NULL`),
    uniqueIndex('roles_company_code_uq').on(t.companyId, t.code).where(sql`${t.companyId} IS NOT NULL`),
  ],
);

export const permissions = pgTable('permissions', {
  id: id(),
  code: varchar('code', { length: 100 }).notNull().unique(),
  name: varchar('name', { length: 200 }).notNull(),
  description: text('description'),
  resource: varchar('resource', { length: 60 }).notNull(),
  action: varchar('action', { length: 60 }).notNull(),
});

export const rolePermissions = pgTable(
  'role_permissions',
  {
    roleId: uuid('role_id').notNull().references(() => roles.id, { onDelete: 'restrict' }),
    permissionId: uuid('permission_id').notNull().references(() => permissions.id, { onDelete: 'restrict' }),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.permissionId] })],
);

export const membershipRoles = pgTable(
  'membership_roles',
  {
    membershipId: uuid('membership_id').notNull().references(() => companyMemberships.id, { onDelete: 'restrict' }),
    roleId: uuid('role_id').notNull().references(() => roles.id, { onDelete: 'restrict' }),
    assignedBy: uuid('assigned_by'),
    assignedAt: timestamp('assigned_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.membershipId, t.roleId] }),
    // Decisión D-2: un único rol por membresía en la v1.
    uniqueIndex('membership_roles_single_role_uq').on(t.membershipId),
  ],
);

export const loginSessions = pgTable(
  'login_sessions',
  {
    id: id(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
    membershipId: uuid('membership_id').notNull().references(() => companyMemberships.id, { onDelete: 'restrict' }),
    refreshTokenHash: varchar('refresh_token_hash', { length: 128 }).notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    revokedReason: varchar('revoked_reason', { length: 60 }),
    ipAddress: inet('ip_address'),
    userAgent: varchar('user_agent', { length: 400 }),
    createdAt: createdAt(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
  },
  (t) => [index('login_sessions_user_idx').on(t.userId)],
);

const tokenTable = (name: string) =>
  pgTable(name, {
    id: id(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
    tokenHash: varchar('token_hash', { length: 128 }).notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: createdAt(),
  });

export const emailVerificationTokens = tokenTable('email_verification_tokens');

export const passwordResetTokens = pgTable('password_reset_tokens', {
  id: id(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
  tokenHash: varchar('token_hash', { length: 128 }).notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  /** Si lo originó un administrador (restablecimiento administrativo). */
  requestedBy: uuid('requested_by'),
  createdAt: createdAt(),
});

/** H-1: códigos de verificación en dos pasos enviados por correo. */
export const twoFactorChallenges = pgTable(
  'two_factor_challenges',
  {
    id: id(),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
    membershipId: uuid('membership_id').notNull().references(() => companyMemberships.id, { onDelete: 'restrict' }),
    codeHash: varchar('code_hash', { length: 128 }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    attempts: integer('attempts').notNull().default(0),
    consumedAt: timestamp('consumed_at', { withTimezone: true }),
    ipAddress: inet('ip_address'),
    createdAt: createdAt(),
  },
  (t) => [index('two_factor_user_idx').on(t.userId, t.createdAt)],
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: id(),
    /** Nulo solo para eventos sin empresa (por ejemplo, intento de login fallido). */
    companyId: uuid('company_id').references(() => companies.id, { onDelete: 'restrict' }),
    actorId: uuid('actor_id'),
    action: varchar('action', { length: 100 }).notNull(),
    entityType: varchar('entity_type', { length: 60 }).notNull(),
    entityId: uuid('entity_id'),
    beforeData: jsonb('before_data'),
    afterData: jsonb('after_data'),
    reason: varchar('reason', { length: 500 }),
    ipAddress: inet('ip_address'),
    userAgent: varchar('user_agent', { length: 400 }),
    requestId: varchar('request_id', { length: 64 }),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('audit_company_time_idx').on(t.companyId, t.occurredAt),
    index('audit_entity_idx').on(t.entityType, t.entityId),
    index('audit_actor_time_idx').on(t.actorId, t.occurredAt),
  ],
);

export const files = pgTable(
  'files',
  {
    id: id(),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    storageProvider: varchar('storage_provider', { length: 20 }).notNull(),
    /** Clave no predecible: empresa/aaaa/mm/uuid. Nunca el nombre original. */
    storageKey: varchar('storage_key', { length: 300 }).notNull().unique(),
    originalName: varchar('original_name', { length: 255 }).notNull(),
    mimeType: varchar('mime_type', { length: 100 }).notNull(),
    sizeBytes: bigint('size_bytes', { mode: 'number' }).notNull(),
    checksum: varchar('checksum', { length: 64 }).notNull(),
    uploadedBy: uuid('uploaded_by').notNull(),
    uploadedAt: timestamp('uploaded_at', { withTimezone: true }).notNull().defaultNow(),
    status: varchar('status', { length: 20 }).notNull().default('ACTIVE'),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
  },
  (t) => [index('files_company_idx').on(t.companyId, t.uploadedAt)],
);

export const fileVersions = pgTable(
  'file_versions',
  {
    id: id(),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    fileId: uuid('file_id').notNull().references(() => files.id, { onDelete: 'restrict' }),
    versionNumber: integer('version_number').notNull(),
    storageKey: varchar('storage_key', { length: 300 }).notNull().unique(),
    checksum: varchar('checksum', { length: 64 }).notNull(),
    uploadedBy: uuid('uploaded_by').notNull(),
    uploadedAt: timestamp('uploaded_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('file_versions_file_version_uq').on(t.fileId, t.versionNumber)],
);

/*
 * Fase 2 — Catálogos (Documento 03 §5, Documento 04 §5).
 * Materiales y categorías son administrables por empresa. Nada se borra:
 * se archivan (status = ARCHIVED). Ningún dato de fabricación viene precargado.
 */

export const materials = pgTable(
  'materials',
  {
    id: id(),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    code: varchar('code', { length: 30 }).notNull(),
    name: varchar('name', { length: 150 }).notNull(),
    description: text('description'),
    status: varchar('status', { length: 20 }).notNull().default('ACTIVE'),
    createdBy: uuid('created_by').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    updatedBy: uuid('updated_by'),
  },
  (t) => [uniqueIndex('materials_company_code_uq').on(t.companyId, sql`lower(${t.code})`)],
);

export const componentCategories = pgTable(
  'component_categories',
  {
    id: id(),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    /** Árbol ilimitado: nulo = categoría raíz. */
    parentId: uuid('parent_id').references((): AnyPgColumn => componentCategories.id, { onDelete: 'restrict' }),
    /** También sirve de prefijo para el código MODULARES automático de componentes. */
    code: varchar('code', { length: 20 }).notNull(),
    name: varchar('name', { length: 150 }).notNull(),
    description: text('description'),
    sortOrder: integer('sort_order').notNull().default(0),
    status: varchar('status', { length: 20 }).notNull().default('ACTIVE'),
    createdBy: uuid('created_by').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    updatedBy: uuid('updated_by'),
  },
  (t) => [
    uniqueIndex('component_categories_company_code_uq').on(t.companyId, sql`lower(${t.code})`),
    index('component_categories_parent_idx').on(t.companyId, t.parentId),
  ],
);

export const componentCategoryProposals = pgTable(
  'component_category_proposals',
  {
    id: id(),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    proposedBy: uuid('proposed_by').notNull(),
    parentId: uuid('parent_id').references(() => componentCategories.id, { onDelete: 'restrict' }),
    name: varchar('name', { length: 150 }).notNull(),
    description: text('description'),
    /** PENDING | APPROVED | REJECTED */
    status: varchar('status', { length: 20 }).notNull().default('PENDING'),
    reviewedBy: uuid('reviewed_by'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    reviewNote: varchar('review_note', { length: 500 }),
    /** Categoría creada al aprobar. */
    createdCategoryId: uuid('created_category_id').references(() => componentCategories.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
  },
  (t) => [index('category_proposals_company_status_idx').on(t.companyId, t.status, t.createdAt)],
);

/*
 * Fase 2 — Parte 2: componentes (Documento 03 §5, Documento 04 §5).
 * Medidas: solo las que escribe el administrador; ninguna regla de fabricación
 * se aplica aquí. El precio de referencia llega en la Fase 4.
 */

export const components = pgTable(
  'components',
  {
    id: id(),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    /** Código MODULARES: automático (prefijo de categoría + correlativo) o fijado por el administrador. */
    modularCode: varchar('modular_code', { length: 40 }).notNull(),
    /** Código de fabricación/interno proporcionado por el propietario. */
    manufacturingCode: varchar('manufacturing_code', { length: 60 }),
    name: varchar('name', { length: 200 }).notNull(),
    description: text('description'),
    materialId: uuid('material_id').references(() => materials.id, { onDelete: 'restrict' }),
    /** { lengthMm, widthMm, heightMm, thicknessMm } — cada una opcional. */
    dimensions: jsonb('dimensions').notNull().default(sql`'{}'::jsonb`),
    status: varchar('status', { length: 20 }).notNull().default('ACTIVE'),
    createdBy: uuid('created_by').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    updatedBy: uuid('updated_by'),
  },
  (t) => [
    uniqueIndex('components_company_modular_code_uq').on(t.companyId, sql`lower(${t.modularCode})`),
    uniqueIndex('components_company_manufacturing_code_uq')
      .on(t.companyId, sql`lower(${t.manufacturingCode})`)
      .where(sql`${t.manufacturingCode} is not null`),
    index('components_company_status_idx').on(t.companyId, t.status),
  ],
);

export const componentCategoryLinks = pgTable(
  'component_category_links',
  {
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    componentId: uuid('component_id').notNull().references(() => components.id, { onDelete: 'restrict' }),
    categoryId: uuid('category_id').notNull().references(() => componentCategories.id, { onDelete: 'restrict' }),
    /** La categoría principal da el prefijo del código automático. */
    isPrimary: boolean('is_primary').notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.componentId, t.categoryId] }), index('component_category_links_category_idx').on(t.companyId, t.categoryId)],
);

export const componentFiles = pgTable(
  'component_files',
  {
    id: id(),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    componentId: uuid('component_id').notNull().references(() => components.id, { onDelete: 'restrict' }),
    fileId: uuid('file_id').notNull().references(() => files.id, { onDelete: 'restrict' }),
    /** PHOTO | DRAWING | MODEL_3D */
    fileType: varchar('file_type', { length: 20 }).notNull(),
    isPrimary: boolean('is_primary').notNull().default(false),
    versionLabel: varchar('version_label', { length: 40 }),
    status: varchar('status', { length: 20 }).notNull().default('ACTIVE'),
    createdBy: uuid('created_by').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('component_files_component_file_uq').on(t.componentId, t.fileId),
    index('component_files_file_idx').on(t.companyId, t.fileId),
  ],
);

/** Correlativo del código MODULARES automático, por empresa y prefijo. */
export const componentCodeSequences = pgTable(
  'component_code_sequences',
  {
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    prefix: varchar('prefix', { length: 20 }).notNull(),
    lastValue: integer('last_value').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.companyId, t.prefix] })],
);

/**
 * Binarios guardados en la propia base de datos. Solo para el entorno de
 * revisión gratuito (STORAGE_DRIVER=db), donde no hay almacenamiento de objetos.
 * En producción se usa S3; aquí nunca se guardan datos que no sean de revisión.
 */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => 'bytea' });

export const fileBlobs = pgTable('file_blobs', {
  storageKey: varchar('storage_key', { length: 300 }).primaryKey(),
  companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
  data: bytea('data').notNull(),
  createdAt: createdAt(),
});

/*
 * Fase 2 — Parte 3: familias de mobiliario, compatibilidades y solicitudes
 * de componentes faltantes (Documento 03 §5, Documento 04 §5).
 * Ninguna compatibilidad se crea sola: solo las que marcan diseñador o administrador.
 */

export const furnitureFamilies = pgTable(
  'furniture_families',
  {
    id: id(),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    code: varchar('code', { length: 20 }).notNull(),
    name: varchar('name', { length: 150 }).notNull(),
    description: text('description'),
    status: varchar('status', { length: 20 }).notNull().default('ACTIVE'),
    createdBy: uuid('created_by').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    updatedBy: uuid('updated_by'),
  },
  (t) => [uniqueIndex('furniture_families_company_code_uq').on(t.companyId, sql`lower(${t.code})`)],
);

export const componentCompatibilities = pgTable(
  'component_compatibilities',
  {
    id: id(),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    componentId: uuid('component_id').notNull().references(() => components.id, { onDelete: 'restrict' }),
    furnitureFamilyId: uuid('furniture_family_id').notNull().references(() => furnitureFamilies.id, { onDelete: 'restrict' }),
    /** Regla técnica que respalda la compatibilidad: las reglas llegan en una fase posterior. */
    ruleId: uuid('rule_id'),
    /** ACTIVE | ARCHIVED (quitar una compatibilidad la archiva; queda en la auditoría). */
    status: varchar('status', { length: 20 }).notNull().default('ACTIVE'),
    createdBy: uuid('created_by').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    updatedBy: uuid('updated_by'),
  },
  (t) => [
    uniqueIndex('component_compatibilities_component_family_uq').on(t.componentId, t.furnitureFamilyId),
    index('component_compatibilities_family_idx').on(t.companyId, t.furnitureFamilyId, t.status),
  ],
);

export const componentRequests = pgTable(
  'component_requests',
  {
    id: id(),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    requestedBy: uuid('requested_by').notNull(),
    name: varchar('name', { length: 200 }).notNull(),
    description: text('description'),
    proposedMaterialId: uuid('proposed_material_id').references(() => materials.id, { onDelete: 'restrict' }),
    /** Medidas que sugiere quien solicita; el administrador decide las oficiales. */
    dimensions: jsonb('dimensions').notNull().default(sql`'{}'::jsonb`),
    /** PENDING | APPROVED | REJECTED */
    status: varchar('status', { length: 20 }).notNull().default('PENDING'),
    reviewedBy: uuid('reviewed_by'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    reviewNote: varchar('review_note', { length: 500 }),
    /** Componente oficial creado al aprobar. */
    createdComponentId: uuid('created_component_id').references(() => components.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
  },
  (t) => [index('component_requests_company_status_idx').on(t.companyId, t.status, t.createdAt)],
);

/*
 * Fase 2 — Parte 4: favoritos (Documento 03 §5, Documento 04 §5).
 * Una sola lista personal por usuario; sin colecciones adicionales.
 */
export const componentFavorites = pgTable(
  'component_favorites',
  {
    id: id(),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
    componentId: uuid('component_id').notNull().references(() => components.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('component_favorites_user_component_uq').on(t.userId, t.componentId), index('component_favorites_company_user_idx').on(t.companyId, t.userId)],
);

/*
 * Fase 3 — Parte 1: módulos oficiales versionados (Documento 03 §5, Documento 04 §6).
 * Cada aprobación crea una versión nueva; las versiones aprobadas no se modifican.
 * Cantidades y medidas las escribe el administrador; el precio llega en la Fase 4.
 */

export const modules = pgTable(
  'modules',
  {
    id: id(),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    /** Nulo mientras es un borrador del diseñador: el código oficial se asigna al aprobarlo. */
    moduleCode: varchar('module_code', { length: 40 }),
    name: varchar('name', { length: 200 }).notNull(),
    familyId: uuid('family_id').references(() => furnitureFamilies.id, { onDelete: 'restrict' }),
    description: text('description'),
    /**
     * Oficiales: PUBLISHED | ARCHIVED.
     * Borradores del diseñador (Parte 2): PRIVATE → PENDING → PUBLISHED (módulo nuevo) o MERGED
     * (aprobado como versión nueva del módulo de origen); DISCARDED si el diseñador lo descarta.
     */
    publicationStatus: varchar('publication_status', { length: 20 }).notNull().default('PUBLISHED'),
    /** Versión oficial de la que se duplicó el borrador. */
    sourceVersionId: uuid('source_version_id'),
    /** Última nota del administrador al rechazar el borrador. */
    reviewNote: varchar('review_note', { length: 500 }),
    createdBy: uuid('created_by').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    updatedBy: uuid('updated_by'),
  },
  (t) => [
    uniqueIndex('modules_company_code_uq').on(t.companyId, sql`lower(${t.moduleCode})`),
    index('modules_company_status_idx').on(t.companyId, t.publicationStatus),
  ],
);

export const moduleVersions = pgTable(
  'module_versions',
  {
    id: id(),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    moduleId: uuid('module_id').notNull().references(() => modules.id, { onDelete: 'restrict' }),
    versionNumber: integer('version_number').notNull(),
    versionLabel: varchar('version_label', { length: 40 }),
    /** Medidas generales del módulo en mm: { lengthMm, widthMm, heightMm }. */
    dimensions: jsonb('dimensions').notNull().default(sql`'{}'::jsonb`),
    seatCount: integer('seat_count'),
    /** DRAFT (editable) | PENDING (enviada a aprobación) | APPROVED (inmutable). */
    status: varchar('status', { length: 20 }).notNull().default('APPROVED'),
    changeNote: varchar('change_note', { length: 500 }),
    createdBy: uuid('created_by').notNull(),
    approvedBy: uuid('approved_by'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('module_versions_module_number_uq').on(t.moduleId, t.versionNumber)],
);

export const moduleVersionComponents = pgTable(
  'module_version_components',
  {
    id: id(),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    moduleVersionId: uuid('module_version_id').notNull().references(() => moduleVersions.id, { onDelete: 'restrict' }),
    componentId: uuid('component_id').notNull().references(() => components.id, { onDelete: 'restrict' }),
    quantity: numeric('quantity', { precision: 12, scale: 3 }).notNull(),
    dimensionsOverride: jsonb('dimensions_override'),
    /** Se llena al haber precios (Fase 4). */
    unitPriceSnapshot: numeric('unit_price_snapshot', { precision: 14, scale: 2 }),
    currencyCode: varchar('currency_code', { length: 3 }),
    /** Los accesorios se incluyen en el precio del mueble y no se muestran aparte en la cotización. */
    isAccessory: boolean('is_accessory').notNull().default(false),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (t) => [uniqueIndex('module_version_components_uq').on(t.moduleVersionId, t.componentId)],
);

export const moduleVersionFiles = pgTable(
  'module_version_files',
  {
    id: id(),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    moduleVersionId: uuid('module_version_id').notNull().references(() => moduleVersions.id, { onDelete: 'restrict' }),
    fileId: uuid('file_id').notNull().references(() => files.id, { onDelete: 'restrict' }),
    /** IMAGE | DRAWING | MODEL_3D */
    fileType: varchar('file_type', { length: 20 }).notNull(),
    createdBy: uuid('created_by').notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('module_version_files_uq').on(t.moduleVersionId, t.fileId)],
);

/** Correlativo del código de módulo, por empresa. */
export const moduleCodeSequences = pgTable(
  'module_code_sequences',
  {
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    prefix: varchar('prefix', { length: 20 }).notNull(),
    lastValue: integer('last_value').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.companyId, t.prefix] })],
);

/* ───────────── Fase 3 — Configuraciones completas (Documento 03 §5) ───────────── */

/**
 * Configuración completa: varios módulos (versiones concretas) y componentes directos.
 * Distribución (arrangement_type) limitada a FACING (enfrentadas) e ISLAND (isla).
 * Las configuraciones de prueba (Documento 03 `test_configurations`) se guardan aquí mismo
 * con publication_status = TEST y `expires_at` (30 días); ver docs/DECISIONS.md D-…
 */
export const furnitureConfigurations = pgTable(
  'furniture_configurations',
  {
    id: id(),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    /** Nulo mientras es borrador o prueba: el código oficial se asigna al publicarla. */
    configurationCode: varchar('configuration_code', { length: 40 }),
    name: varchar('name', { length: 200 }).notNull(),
    familyId: uuid('family_id').references(() => furnitureFamilies.id, { onDelete: 'restrict' }),
    /** FACING | ISLAND */
    arrangementType: varchar('arrangement_type', { length: 20 }).notNull(),
    description: text('description'),
    /** PUBLISHED | ARCHIVED | PRIVATE | PENDING | MERGED | DISCARDED | TEST */
    publicationStatus: varchar('publication_status', { length: 20 }).notNull().default('PUBLISHED'),
    sourceVersionId: uuid('source_version_id'),
    reviewNote: varchar('review_note', { length: 500 }),
    /** Solo pruebas: vencen a los 30 días de crearse. */
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    /** Publicada por el diseñador desde una prueba (con aviso al administrador). */
    publishedFromTest: boolean('published_from_test').notNull().default(false),
    createdBy: uuid('created_by').notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    updatedBy: uuid('updated_by'),
  },
  (t) => [
    uniqueIndex('furniture_configurations_company_code_uq').on(t.companyId, sql`lower(${t.configurationCode})`),
    index('furniture_configurations_company_status_idx').on(t.companyId, t.publicationStatus),
  ],
);

export const configurationVersions = pgTable(
  'configuration_versions',
  {
    id: id(),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    configurationId: uuid('configuration_id').notNull().references(() => furnitureConfigurations.id, { onDelete: 'restrict' }),
    versionNumber: integer('version_number').notNull(),
    versionLabel: varchar('version_label', { length: 40 }),
    /** Medidas generales en mm: { lengthMm, widthMm, heightMm }. Las escribe una persona. */
    overallDimensions: jsonb('overall_dimensions').notNull().default(sql`'{}'::jsonb`),
    seatCount: integer('seat_count'),
    /** DRAFT | PENDING | APPROVED */
    status: varchar('status', { length: 20 }).notNull().default('APPROVED'),
    changeNote: varchar('change_note', { length: 500 }),
    createdBy: uuid('created_by').notNull(),
    approvedBy: uuid('approved_by'),
    approvedAt: timestamp('approved_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('configuration_versions_number_uq').on(t.configurationId, t.versionNumber)],
);

export const configurationVersionModules = pgTable(
  'configuration_version_modules',
  {
    id: id(),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    configurationVersionId: uuid('configuration_version_id').notNull().references(() => configurationVersions.id, { onDelete: 'restrict' }),
    moduleVersionId: uuid('module_version_id').notNull().references(() => moduleVersions.id, { onDelete: 'restrict' }),
    quantity: integer('quantity').notNull(),
    /** Posición y orientación: sin uso hasta tener reglas de colocación confirmadas. */
    positionData: jsonb('position_data'),
    orientation: varchar('orientation', { length: 20 }),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (t) => [uniqueIndex('configuration_version_modules_uq').on(t.configurationVersionId, t.moduleVersionId)],
);

export const configurationVersionComponents = pgTable(
  'configuration_version_components',
  {
    id: id(),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    configurationVersionId: uuid('configuration_version_id').notNull().references(() => configurationVersions.id, { onDelete: 'restrict' }),
    componentId: uuid('component_id').notNull().references(() => components.id, { onDelete: 'restrict' }),
    quantity: numeric('quantity', { precision: 12, scale: 3 }).notNull(),
    dimensionsOverride: jsonb('dimensions_override'),
    unitPriceSnapshot: numeric('unit_price_snapshot', { precision: 14, scale: 2 }),
    currencyCode: varchar('currency_code', { length: 3 }),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (t) => [uniqueIndex('configuration_version_components_uq').on(t.configurationVersionId, t.componentId)],
);

export const configurationVersionFiles = pgTable(
  'configuration_version_files',
  {
    id: id(),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    configurationVersionId: uuid('configuration_version_id').notNull().references(() => configurationVersions.id, { onDelete: 'restrict' }),
    fileId: uuid('file_id').notNull().references(() => files.id, { onDelete: 'restrict' }),
    /** IMAGE | DRAWING | MODEL_3D */
    fileType: varchar('file_type', { length: 20 }).notNull(),
    createdBy: uuid('created_by').notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('configuration_version_files_uq').on(t.configurationVersionId, t.fileId)],
);

/** Avisos dentro de la aplicación (Documento 03 §9). En la Fase 3 solo el aviso de prueba publicada. */
export const notifications = pgTable(
  'notifications',
  {
    id: id(),
    companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'restrict' }),
    recipientId: uuid('recipient_id').notNull().references(() => users.id, { onDelete: 'restrict' }),
    notificationType: varchar('notification_type', { length: 60 }).notNull(),
    title: varchar('title', { length: 200 }).notNull(),
    body: text('body'),
    entityType: varchar('entity_type', { length: 60 }),
    entityId: uuid('entity_id'),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index('notifications_recipient_idx').on(t.recipientId, t.readAt)],
);
