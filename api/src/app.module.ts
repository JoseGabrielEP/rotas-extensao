import { Controller, Get, Module, type DynamicModule } from '@nestjs/common';
import { CoreModule } from './common/core.module';
import type { MemoriaStore } from './common/store/memoria.store';
import type { Env } from './config/env';
import { ClientesModule } from './modules/clientes/clientes.controller';
import { RotasModule } from './modules/rotas/rotas.module';

@Controller('health')
export class HealthController {
  /** Verificação de vida. */
  @Get()
  health() {
    return { status: 'ok' };
  }
}

@Module({})
export class AppModule {
  static forRoot(env: Env, store?: MemoriaStore): DynamicModule {
    return {
      module: AppModule,
      controllers: [HealthController],
      imports: [CoreModule.forRoot(env, store), ClientesModule, RotasModule],
    };
  }
}
