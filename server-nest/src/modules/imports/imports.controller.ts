import { Body, Controller, Delete, Get, Param, Patch, Post, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { z } from 'zod';
import { badRequest } from '../../shared/app-error';
import { MAX_FILE_BYTES, cleanFileName } from '../../shared/files.service';
import { Zod } from '../../shared/zod';
import { type Actor, Me, TenantId } from '../auth/access';
import { ImportsService, Recurrency, Rename, RowEdit } from './imports.service';

const Edits = z.object({ rows: z.array(RowEdit).min(1).max(20_000) });
const Commit = z.object({ bookingIncome: z.boolean().default(true) });

@Controller('imports')
export class ImportsController {
  constructor(private readonly imports: ImportsService) {}

  @Get()
  list(@TenantId() t: string) {
    return this.imports.list(t);
  }

  @Get(':id')
  get(@TenantId() t: string, @Param('id') id: string) {
    return this.imports.get(t, id);
  }

  @Post()
  @UseInterceptors(FilesInterceptor('files', 20, { limits: { fileSize: MAX_FILE_BYTES } }))
  upload(@Me() me: Actor, @UploadedFiles() files?: Express.Multer.File[]) {
    if (!files?.length) throw badRequest('Выберите файлы', 'Choose files');
    return this.imports.upload(
      me,
      files.map((f) => ({ name: cleanFileName(f.originalname), mime: f.mimetype, data: f.buffer })),
    );
  }

  @Patch(':id')
  edit(@TenantId() t: string, @Param('id') id: string, @Body(new Zod(Edits)) body: z.infer<typeof Edits>) {
    return this.imports.edit(t, id, body.rows);
  }

  @Post(':id/rename')
  rename(@TenantId() t: string, @Param('id') id: string, @Body(new Zod(Rename)) body: Rename) {
    return this.imports.rename(t, id, body);
  }

  @Post(':id/currency')
  currency(@TenantId() t: string, @Param('id') id: string, @Body(new Zod(Recurrency)) body: z.infer<typeof Recurrency>) {
    return this.imports.recurrency(t, id, body.currency);
  }

  @Post(':id/commit')
  commit(@TenantId() t: string, @Param('id') id: string, @Body(new Zod(Commit)) body: z.infer<typeof Commit>) {
    return this.imports.commit(t, id, body.bookingIncome);
  }

  @Post(':id/undo')
  undo(@TenantId() t: string, @Param('id') id: string) {
    return this.imports.undo(t, id);
  }

  @Post(':id/retry')
  retry(@TenantId() t: string, @Param('id') id: string) {
    return this.imports.retry(t, id);
  }

  @Delete(':id')
  remove(@TenantId() t: string, @Param('id') id: string) {
    return this.imports.remove(t, id);
  }
}
