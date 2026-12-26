import { Controller, Get, Param, Post, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { MinAccess, Public, TenantId } from '../modules/auth/access';
import { badRequest } from './app-error';
import { FilesService, MAX_FILE_BYTES, cleanFileName } from './files.service';

const INLINE = /^(image\/(jpeg|png|webp|gif|avif)|application\/pdf)$/;

@Controller('files')
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @MinAccess('staff')
  @Post('photo')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_FILE_BYTES, files: 1 } }))
  async photo(@TenantId() tenantId: string, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw badRequest('Выберите файл', 'Choose a file');
    const saved = await this.files.savePhoto(tenantId, {
      name: cleanFileName(file.originalname),
      mime: file.mimetype,
      data: file.buffer,
    });
    return { ref: saved.id, url: this.files.link(saved.id) };
  }

  @Public()
  @Get(':id')
  async open(@Param('id') id: string, @Query('s') signature: string, @Res() res: Response) {
    const file = await this.files.openLink(id, signature ?? '');
    const inline = INLINE.test(file.mime);
    res.setHeader('content-type', inline ? file.mime : 'application/octet-stream');
    res.setHeader('content-disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.name)}`);
    res.setHeader('cache-control', 'private, max-age=31536000, immutable');
    res.setHeader('content-security-policy', "default-src 'none'; sandbox");
    res.end(Buffer.from(file.data));
  }
}
