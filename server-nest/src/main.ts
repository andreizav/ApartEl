import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './configure';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true });
  configureApp(app);
  const port = Number(process.env.PORT || 4000);
  await app.listen(port, '0.0.0.0');
  new Logger('ApartEl').log(`Listening on port ${port}`);
}

bootstrap().catch((error: unknown) => {
  new Logger('ApartEl').error(error instanceof Error ? error.message : error);
  process.exit(1);
});
