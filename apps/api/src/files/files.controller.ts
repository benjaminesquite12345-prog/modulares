import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { FILE_LIMITS } from '@modulares/contracts';
import { PERMISSIONS } from '@modulares/permissions';
import { Auth, Public, RequirePermissions } from '../common/decorators';
import { AppError, Errors } from '../common/errors';
import { clientMeta, type AuthContext } from '../common/request';
import { FilesService, STORAGE, type UploadedBinary } from './files.service';
import { SignedUrlStorage, type StorageAdapter } from './storage';
import { HttpStatus } from '@nestjs/common';

@Controller('files')
export class FilesController {
  constructor(
    private readonly files: FilesService,
    @Inject(STORAGE) private readonly storage: StorageAdapter,
  ) {}

  @Post()
  @RequirePermissions(PERMISSIONS.FILES_UPLOAD)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: FILE_LIMITS.uploadMaxBytes, files: 1 } }))
  upload(@Auth() a: AuthContext, @UploadedFile() file: UploadedBinary | undefined, @Req() req: Request) {
    return this.files.upload(a, file, clientMeta(req));
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.FILES_READ)
  metadata(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.files.metadata(a, id);
  }

  @Get(':id/url')
  @RequirePermissions(PERMISSIONS.FILES_READ)
  url(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.files.downloadUrl(a, id);
  }

  @Post(':id/archive')
  @HttpCode(204)
  @RequirePermissions(PERMISSIONS.FILES_UPLOAD)
  async archive(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request, @Body() _b: unknown) {
    await this.files.setArchived(a, id, true, clientMeta(req));
  }

  @Post(':id/restore')
  @HttpCode(204)
  @RequirePermissions(PERMISSIONS.USERS_MANAGE)
  async restore(@Auth() a: AuthContext, @Param('id', ParseUUIDPipe) id: string, @Req() req: Request) {
    await this.files.setArchived(a, id, false, clientMeta(req));
  }

  /**
   * Descarga con URL temporal firmada (solo almacenamiento local). La firma la
   * emite /files/:id/url tras validar permisos; aquí solo se verifica la firma.
   */
  @Public()
  @Get('content/:token')
  async content(@Param('token') token: string, @Res() res: Response) {
    if (!(this.storage instanceof SignedUrlStorage)) throw Errors.notFound();
    const d = this.storage.verify(token);
    if (!d) throw new AppError(HttpStatus.FORBIDDEN, 'URL_EXPIRED', 'El enlace de descarga no es válido o venció');
    const body = await this.storage.read(d.key);
    res.setHeader('Content-Type', d.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(d.fileName)}`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.send(body);
  }
}
