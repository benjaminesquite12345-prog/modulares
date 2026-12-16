/**
 * Catálogo central de roles, permisos y navegación de MODULARES.
 *
 * Fuente única usada por el backend (autorización real) y por el frontend
 * (solo para decidir qué mostrar). Ocultar un elemento en la interfaz NO es
 * un control de seguridad: el backend valida cada permiso.
 */

export const ROLE_CODES = ['ADMIN', 'SUPERVISOR', 'DESIGNER', 'SALES_ADVISOR'] as const;
export type RoleCode = (typeof ROLE_CODES)[number];

export const ROLE_NAMES: Record<RoleCode, { es: string; en: string }> = {
  ADMIN: { es: 'Administrador principal', en: 'Main administrator' },
  SUPERVISOR: { es: 'Supervisor', en: 'Supervisor' },
  DESIGNER: { es: 'Diseñador', en: 'Designer' },
  SALES_ADVISOR: { es: 'Asesora de ventas', en: 'Sales advisor' },
};

/** Permisos por fase. Cada fase añade los suyos. */
export const PERMISSIONS = {
  USERS_READ: 'users.read',
  USERS_APPROVE: 'users.approve',
  USERS_MANAGE: 'users.manage',
  USERS_RESET_ACCESS: 'users.reset_access',
  AUDIT_READ: 'audit.read',
  COMPANY_SETTINGS_READ: 'company.settings.read',
  COMPANY_SETTINGS_UPDATE: 'company.settings.update',
  FILES_UPLOAD: 'files.upload',
  FILES_READ: 'files.read',
  // Fase 2 — Catálogos
  CATALOG_READ: 'catalog.read',
  CATALOG_MANAGE: 'catalog.manage',
  CATALOG_PROPOSE: 'catalog.propose',
  CATALOG_COMPATIBILITY_MANAGE: 'catalog.compatibility.manage',
  // Fase 3 — Módulos y configuraciones
  MODULES_READ: 'modules.read',
  MODULES_MANAGE: 'modules.manage',
  MODULES_DESIGN: 'modules.design',
} as const;
export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];
export const ALL_PERMISSIONS = Object.values(PERMISSIONS) as PermissionCode[];

export const PERMISSION_DESCRIPTIONS: Record<PermissionCode, string> = {
  'users.read': 'Consultar usuarios y membresías de la empresa',
  'users.approve': 'Aprobar o rechazar registros pendientes',
  'users.manage': 'Bloquear, desactivar, reactivar y cambiar roles',
  'users.reset_access': 'Restablecer el acceso de un usuario',
  'audit.read': 'Consultar el registro completo de auditoría',
  'company.settings.read': 'Consultar la configuración de la empresa',
  'company.settings.update': 'Modificar la configuración de la empresa',
  'files.upload': 'Subir archivos',
  'files.read': 'Descargar archivos autorizados',
  'catalog.read': 'Consultar la biblioteca: materiales, categorías y componentes',
  'catalog.manage': 'Crear, editar y archivar materiales, categorías y componentes oficiales',
  'catalog.propose': 'Proponer categorías y solicitar componentes faltantes',
  'catalog.compatibility.manage': 'Indicar con qué familias de mobiliario es compatible cada componente',
  'modules.read': 'Consultar módulos y su desglose de componentes',
  'modules.manage': 'Crear, versionar y archivar los módulos oficiales; aprobar borradores',
  'modules.design': 'Duplicar módulos, ajustarlos en privado y enviarlos a aprobación',
};

/**
 * Matriz rol × permiso.
 * Fase 1 — Documento 01 §3: solo el Administrador principal administra usuarios y
 * consulta la auditoría completa (§19).
 * Fase 2 — Documento 04 §5: solo el administrador crea el catálogo oficial; el
 * diseñador consulta y propone; el supervisor no modifica el catálogo general
 * (§8.2) y la asesora de ventas no ve componentes internos (§8). Diseñador y
 * administrador administran las compatibilidades componente ↔ familia (§5).
 * Fase 3 — Documento 04 §6: el administrador crea y versiona los módulos oficiales.
 * La asesora de ventas no ve el desglose de componentes (§8, §11.9): sin `modules.read`.
 */
export const ROLE_PERMISSIONS: Record<RoleCode, readonly PermissionCode[]> = {
  ADMIN: ALL_PERMISSIONS,
  SUPERVISOR: ['company.settings.read', 'files.upload', 'files.read', 'catalog.read', 'modules.read'],
  DESIGNER: ['company.settings.read', 'files.upload', 'files.read', 'catalog.read', 'catalog.propose', 'catalog.compatibility.manage', 'modules.read', 'modules.design'],
  SALES_ADVISOR: ['company.settings.read', 'files.upload', 'files.read'],
};

export function roleHasPermission(role: RoleCode, permission: PermissionCode): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function isRoleCode(value: unknown): value is RoleCode {
  return typeof value === 'string' && (ROLE_CODES as readonly string[]).includes(value);
}

/** Navegación por rol. `phase` indica en qué fase estará disponible la sección. */
export interface NavItem {
  key: string;
  href: string;
  phase: number;
  roles: readonly RoleCode[];
}

const ALL_ROLES = ROLE_CODES;

export const NAV_ITEMS: readonly NavItem[] = [
  { key: 'dashboard', href: '/app', phase: 1, roles: ALL_ROLES },
  { key: 'library', href: '/app/biblioteca', phase: 2, roles: ['ADMIN', 'SUPERVISOR', 'DESIGNER'] },
  { key: 'modules', href: '/app/modulos', phase: 3, roles: ['ADMIN', 'SUPERVISOR', 'DESIGNER'] },
  { key: 'rules', href: '/app/reglas', phase: 4, roles: ['ADMIN', 'DESIGNER'] },
  { key: 'requests', href: '/app/solicitudes', phase: 5, roles: ALL_ROLES },
  { key: 'projects', href: '/app/proyectos', phase: 5, roles: ALL_ROLES },
  { key: 'board', href: '/app/tablero', phase: 5, roles: ALL_ROLES },
  { key: 'quotes', href: '/app/cotizaciones', phase: 6, roles: ALL_ROLES },
  { key: 'productivity', href: '/app/productividad', phase: 8, roles: ['ADMIN', 'SUPERVISOR', 'DESIGNER'] },
  { key: 'users', href: '/app/admin/usuarios', phase: 1, roles: ['ADMIN'] },
  { key: 'audit', href: '/app/admin/auditoria', phase: 1, roles: ['ADMIN'] },
  { key: 'settings', href: '/app/admin/empresa', phase: 1, roles: ['ADMIN'] },
  { key: 'support', href: '/app/soporte', phase: 8, roles: ALL_ROLES },
];

export const CURRENT_PHASE = 3;

export function navForRole(role: RoleCode): Array<NavItem & { available: boolean }> {
  return NAV_ITEMS.filter((i) => i.roles.includes(role)).map((i) => ({
    ...i,
    available: i.phase <= CURRENT_PHASE,
  }));
}
