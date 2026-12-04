import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe, Logger } from '@nestjs/common';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { NestExpressApplication } from '@nestjs/platform-express';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create<NestExpressApplication>(AppModule);

  app.disable('x-powered-by');
  app.use(helmet());

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  // El contenido de una nota está limitado a 100 000 caracteres; 1 MB deja
  // margen para JSON y evita cuerpos desproporcionados.
  app.useBodyParser('json', {
    limit: process.env.JSON_BODY_LIMIT || '1mb',
  });

  const allowedOrigins = process.env.CORS_ORIGINS
    ? process.env.CORS_ORIGINS.split(',').map((o) => o.trim())
    : ['http://localhost:3000', 'http://localhost:4100'];

  app.enableCors({
    origin: allowedOrigins,
    credentials: true,
  });

  // Notas y su analítica nunca deben quedar en cachés intermedias, salvo la
  // lectura pública de una nota: esa usa ETag y revalidación obligatoria
  // (`max-age=0, must-revalidate`) para que despublicar se vea al instante.
  app.use((req: any, res: any, next: () => void) => {
    const path: string = req.path ?? '';
    const isPublicNoteRead =
      req.method === 'GET' && /^\/public\/notes\/[^/]+\/?$/.test(path);

    if (
      !isPublicNoteRead &&
      (path.startsWith('/notes') ||
        path.startsWith('/public/notes') ||
        path.startsWith('/private/notes') ||
        path.startsWith('/api-tokens'))
    ) {
      res.setHeader('Cache-Control', 'no-store');
    }
    if (!isPublicNoteRead) {
      res.setHeader('Vary', 'Authorization, Origin');
    }
    if (path.startsWith('/private/notes')) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    }
    next();
  });

  // `req.ip` solo es fiable si el número de proxies de confianza es correcto.
  const trustedHops = Number(process.env.TRUSTED_PROXY_HOPS ?? 1);
  app.set('trust proxy', Number.isFinite(trustedHops) ? trustedHops : 1);

  if (process.env.NODE_ENV === 'production' && !process.env.IP_HASH_PEPPER) {
    logger.warn(
      'IP_HASH_PEPPER is not set. Configure a random pepper before enabling analytics deduplication in production.',
    );
  }

  await app.listen(process.env.PORT || 4100);
  logger.log(`Server running on port ${process.env.PORT || 4100}`);
}
bootstrap();
