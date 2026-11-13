import type { Config } from 'jest';

// Regras de negócio dependem do fuso (dias úteis, "hoje"). Os workers herdam esta variável.
process.env.TZ = 'America/Sao_Paulo';

const config: Config = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  testRegex: 'test/.*\.spec\.ts$',
  transform: { '^.+\.ts$': 'ts-jest' },
  collectCoverageFrom: ['src/**/*.ts'],
  coverageDirectory: './coverage',
  testEnvironment: 'node',
};

export default config;
