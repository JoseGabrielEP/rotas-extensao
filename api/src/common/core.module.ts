import { Global, Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ENV, type Env } from '../config/env';
import { HttpErrorFilter } from './http/exception.filter';
import { MemoriaStore } from './store/memoria.store';

@Global()
@Module({})
export class CoreModule {
  static forRoot(env: Env, store?: MemoriaStore): DynamicModule {
    return {
      module: CoreModule,
      providers: [
        { provide: ENV, useValue: env },
        { provide: MemoriaStore, useValue: store ?? MemoriaStore.comDemo() },
        { provide: APP_FILTER, useClass: HttpErrorFilter },
      ],
      exports: [ENV, MemoriaStore],
    };
  }
}
