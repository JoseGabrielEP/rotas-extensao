import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import type { MemoriaStore } from './common/store/memoria.store';
import type { Env } from './config/env';

/** Cria a aplicação configurada (usado pelo main.ts e pelos testes e2e). */
export async function createApp(env: Env, opcoes: { store?: MemoriaStore } = {}): Promise<INestApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(env, opcoes.store), {
    logger: env.NODE_ENV === 'test' ? ['error'] : ['log', 'warn', 'error'],
  });
  app.setGlobalPrefix('api');
  app.useBodyParser('json', { limit: '2mb' });
  app.enableCors({
    origin: env.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean),
    credentials: false,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type'],
  });
  app.disable('x-powered-by');
  app.enableShutdownHooks();
  return app;
}
