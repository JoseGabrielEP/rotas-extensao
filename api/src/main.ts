// Lê o .env também no `npm run dev` (o `npm start` já usa --env-file-if-exists). Não sobrescreve variáveis já definidas.
try {
  process.loadEnvFile();
} catch {
  // sem .env: usa só o ambiente
}

// Fuso das regras de negócio (dias úteis, "hoje"). Precisa vir antes de qualquer Date.
process.env.TZ ??= 'America/Sao_Paulo';

import { createApp } from './app.factory';
import { loadEnv } from './config/env';

async function bootstrap() {
  const env = loadEnv();
  const app = await createApp(env);
  await app.listen(env.PORT);
  const mapas = env.ORS_API_KEY || env.ORS_BASE_URL ? 'openrouteservice' : 'estimativa';
  console.log(`API de planejamento de rotas em http://localhost:${env.PORT}/api (dados fictícios em memória; distâncias: ${mapas})`);
}

void bootstrap();
