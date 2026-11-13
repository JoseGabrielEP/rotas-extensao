import type { Config } from 'jest';

// Regras de negócio dependem do fuso (dias úteis, "hoje"). Os workers herdam esta variável.
process.env.TZ = 'America/Sao_Paulo';

const config: Config = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  testRegex: 'test/.*\.(spec|e2e-spec)\.ts$',
  // Só TypeScript: o core já vem compilado (core/dist, JavaScript) e não deve ser transformado.
  transform: { '^.+\.ts$': 'ts-jest' },
  transformIgnorePatterns: ['/node_modules/', '/core/dist/'],
  collectCoverageFrom: ['src/**/*.ts', '!src/main.ts'],
  coverageDirectory: './coverage',
  testEnvironment: 'node',
  // Testes e2e sobem a aplicação inteira; evita disputa de porta/recursos.
  maxWorkers: '50%',
};

export default config;
