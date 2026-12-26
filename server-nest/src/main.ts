import { ConsoleLogger, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configureApp } from './configure';

/** Leaves out the hundred lines about routes and modules that Nest writes at every start. */
class StartLog extends ConsoleLogger {
  log(message: unknown, ...rest: unknown[]) {
    if (!/^(RouterExplorer|RoutesResolver|InstanceLoader)$/.test(String(rest.at(-1)))) super.log(message, ...rest);
  }
}

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true, logger: new StartLog() });
  configureApp(app);
  const port = Number(process.env.PORT || 4000);
  await app.listen(port, '0.0.0.0');
  new Logger('ApartEl').log(`Listening on port ${port}`);
}

bootstrap().catch((error: unknown) => {
  new Logger('ApartEl').error(error instanceof Error ? error.message : error);
  process.exit(1);
});
