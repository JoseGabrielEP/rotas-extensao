import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createApp } from '../../src/app.factory';
import { MemoriaStore } from '../../src/common/store/memoria.store';
import { loadEnv } from '../../src/config/env';

export interface TestApp {
  app: INestApplication;
  store: MemoriaStore;
  api: {
    get: (url: string) => request.Test;
    post: (url: string, body?: object) => request.Test;
    put: (url: string, body?: object) => request.Test;
    patch: (url: string, body?: object) => request.Test;
    delete: (url: string) => request.Test;
  };
  close: () => Promise<void>;
}

/**
 * Sobe a API inteira em memória, com os dados fictícios do core. `loadEnv({ NODE_ENV: 'test' })` não lê
 * `process.env`, então o serviço de mapas é sempre a estimativa em linha reta (sem rede).
 */
export async function createTestApp(): Promise<TestApp> {
  const store = MemoriaStore.comDemo();
  const env = loadEnv({ NODE_ENV: 'test' });
  const app = await createApp(env, { store });
  await app.init();
  const server = app.getHttpServer();
  const api: TestApp['api'] = {
    get: (url) => request(server).get(`/api${url}`),
    post: (url, body) => request(server).post(`/api${url}`).send(body ?? {}),
    put: (url, body) => request(server).put(`/api${url}`).send(body ?? {}),
    patch: (url, body) => request(server).patch(`/api${url}`).send(body ?? {}),
    delete: (url) => request(server).delete(`/api${url}`),
  };
  return { app, store, api, close: () => app.close() };
}
