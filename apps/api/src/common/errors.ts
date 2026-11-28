import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * Error de negocio con código estable. La web traduce el código; el mensaje
 * en español es para registros y para clientes de API.
 */
export class AppError extends HttpException {
  constructor(status: HttpStatus, code: string, message: string, details?: Record<string, unknown>) {
    super({ code, message, ...(details ? { details } : {}) }, status);
  }
}

export const Errors = {
  validation: (issues: unknown) => new AppError(HttpStatus.BAD_REQUEST, 'VALIDATION_ERROR', 'Datos inválidos', { issues }),
  invalidCredentials: () => new AppError(HttpStatus.UNAUTHORIZED, 'INVALID_CREDENTIALS', 'Usuario o contraseña incorrectos'),
  unauthenticated: () => new AppError(HttpStatus.UNAUTHORIZED, 'UNAUTHENTICATED', 'Sesión no válida o vencida'),
  forbidden: () => new AppError(HttpStatus.FORBIDDEN, 'FORBIDDEN', 'No tienes permiso para esta acción'),
  notFound: () => new AppError(HttpStatus.NOT_FOUND, 'NOT_FOUND', 'Recurso no encontrado'),
  conflict: (code: string, message: string) => new AppError(HttpStatus.CONFLICT, code, message),
  accountState: (code: string, message: string) => new AppError(HttpStatus.FORBIDDEN, code, message),
  locked: () => new AppError(HttpStatus.TOO_MANY_REQUESTS, 'ACCOUNT_TEMPORARILY_LOCKED', 'Demasiados intentos. Espera 15 minutos.'),
  invalidToken: () => new AppError(HttpStatus.BAD_REQUEST, 'INVALID_OR_EXPIRED_TOKEN', 'El enlace o código no es válido o ya venció'),
  csrf: () => new AppError(HttpStatus.FORBIDDEN, 'CSRF_REJECTED', 'Solicitud rechazada'),
};
