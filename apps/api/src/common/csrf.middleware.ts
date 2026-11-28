import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { Errors } from './errors';

export const CSRF_HEADER = 'x-modulares-csrf';

/**
 * Protección CSRF para sesiones con cookies: toda petición que modifica datos
 * debe llevar una cabecera propia, que un formulario de otro sitio no puede enviar.
 * Se complementa con cookies SameSite=Lax y sin CORS para otros orígenes.
 */
@Injectable()
export class CsrfMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction): void {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    if (req.headers[CSRF_HEADER] !== '1') throw Errors.csrf();
    next();
  }
}
