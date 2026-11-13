import { z } from 'zod';

/** String vazia (ex.: `ORS_API_KEY=` no .env) vale como variável ausente. */
const vazioVira = (v: unknown) => (v === '' ? undefined : v);

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  /** Origens liberadas no CORS, separadas por vírgula. */
  CORS_ORIGINS: z.string().default('http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173'),
  /** Chave do openrouteservice (plano gratuito). Sem chave e sem ORS_BASE_URL: distâncias estimadas. */
  ORS_API_KEY: z.preprocess(vazioVira, z.string().optional()),
  /** Instância própria do ORS (ex.: http://localhost:8082/ors). Padrão: API hospedada. */
  ORS_BASE_URL: z.preprocess(vazioVira, z.string().url().optional()),
  /** Perfil de roteamento: driving-car ou driving-hgv (caminhão). */
  ORS_PERFIL: z.preprocess(vazioVira, z.string().default('driving-car')),
});

export type Env = z.infer<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Configuração inválida: ${issues}`);
  }
  return parsed.data;
}

export const ENV = Symbol('ENV');
