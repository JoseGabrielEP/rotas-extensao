import { Controller, Delete, Get, HttpCode, Logger, Module, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { badRequest } from '../../common/http/errors';
import { list, type Query as Q } from '../../common/http/query';
import { ZBody } from '../../common/http/zod.pipe';
import { ENV, type Env } from '../../config/env';
import { EstimativaGeoProvider, GEO_PROVIDER, type GeoProvider } from './geo/geo-provider';
import { GeoService } from './geo/geo.service';
import { OrsGeoProvider } from './geo/ors-geo-provider';
import {
  configLogisticaSchema,
  geocodificarSchema,
  incluirParadaSchema,
  paradaUpdateSchema,
  planoRotaSchema,
  planoUpdateSchema,
  replanejarSchema,
  simularInclusaoSchema,
} from './rotas.schemas';
import { RotasService } from './rotas.service';

const ORS_HOSPEDADO = 'https://api.openrouteservice.org';

/** ORS quando há chave ou instância própria; senão, estimativa em linha reta. */
export function criarGeoProvider(env: Pick<Env, 'ORS_API_KEY' | 'ORS_BASE_URL' | 'ORS_PERFIL'>, logger = new Logger('RotasModule')): GeoProvider {
  if (env.ORS_BASE_URL || env.ORS_API_KEY) {
    const baseUrl = env.ORS_BASE_URL ?? ORS_HOSPEDADO;
    logger.log(`Serviço de mapas: openrouteservice em ${baseUrl} (perfil ${env.ORS_PERFIL}).`);
    return new OrsGeoProvider({ baseUrl, apiKey: env.ORS_API_KEY, perfil: env.ORS_PERFIL });
  }
  logger.warn('ORS_API_KEY/ORS_BASE_URL ausentes: distâncias de rotas estimadas em linha reta.');
  return new EstimativaGeoProvider();
}

@Controller('logistica')
export class LogisticaController {
  constructor(
    private readonly rotas: RotasService,
    private readonly geo: GeoService,
  ) {}

  @Get('config')
  async config() {
    return { ...(await this.rotas.config()), servicoMapas: this.geo.fonte };
  }

  @Put('config')
  async salvar(@ZBody(configLogisticaSchema) body: z.infer<typeof configLogisticaSchema>) {
    return { ...(await this.rotas.salvarConfig(body)), servicoMapas: this.geo.fonte };
  }

  /** Consumo diário do serviço de mapas (últimos 31 dias). */
  @Get('uso')
  uso() {
    return this.geo.uso();
  }

  @Post('geocodificar')
  @HttpCode(200)
  geocodificar(@ZBody(geocodificarSchema) body: z.infer<typeof geocodificarSchema>) {
    return this.geo.geocodificar(body.texto);
  }
}

@Controller('rotas')
export class RotasController {
  constructor(private readonly rotas: RotasService) {}

  /** Previsão de recompra classificada para os dias informados (lista de oportunidades). */
  @Get('candidatos')
  async candidatos(@Query() q: Q) {
    const dias = list(q, 'dias');
    if (!dias.length || dias.some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d))) badRequest('Informe dias=AAAA-MM-DD (um ou mais, separados por vírgula).');
    const config = await this.rotas.config();
    const todos = await this.rotas.previsoes(dias, config);
    const prioridades = list(q, 'prioridade');
    return prioridades.length ? todos.filter((p) => prioridades.includes(p.prioridade)) : todos;
  }

  @Get('planos')
  listar() {
    return this.rotas.listar();
  }

  @Post('planos')
  criar(@ZBody(planoRotaSchema) body: z.infer<typeof planoRotaSchema>) {
    return this.rotas.criar(body);
  }

  @Get('planos/:id')
  obter(@Param('id') id: string) {
    return this.rotas.obter(id);
  }

  @Put('planos/:id')
  atualizar(@Param('id') id: string, @ZBody(planoUpdateSchema) body: z.infer<typeof planoUpdateSchema>) {
    return this.rotas.atualizar(id, body);
  }

  @Delete('planos/:id')
  @HttpCode(204)
  async excluir(@Param('id') id: string) {
    await this.rotas.excluir(id);
  }

  @Post('planos/:id/simular')
  @HttpCode(200)
  simular(@Param('id') id: string, @ZBody(simularInclusaoSchema) body: z.infer<typeof simularInclusaoSchema>) {
    return this.rotas.simular(id, body);
  }

  @Post('planos/:id/paradas')
  @HttpCode(200)
  incluir(@Param('id') id: string, @ZBody(incluirParadaSchema) body: z.infer<typeof incluirParadaSchema>) {
    return this.rotas.incluir(id, body);
  }

  @Patch('planos/:id/paradas/:clienteId')
  atualizarParada(@Param('id') id: string, @Param('clienteId') clienteId: string, @ZBody(paradaUpdateSchema) body: z.infer<typeof paradaUpdateSchema>) {
    return this.rotas.atualizarParada(id, clienteId, body);
  }

  @Delete('planos/:id/paradas/:clienteId')
  removerParada(@Param('id') id: string, @Param('clienteId') clienteId: string) {
    return this.rotas.removerParada(id, clienteId);
  }

  @Post('planos/:id/replanejar')
  @HttpCode(200)
  replanejar(@Param('id') id: string, @ZBody(replanejarSchema) body: z.infer<typeof replanejarSchema>) {
    return this.rotas.replanejar(id, body);
  }

  @Post('planos/:id/restaurar-original')
  @HttpCode(200)
  restaurar(@Param('id') id: string) {
    return this.rotas.restaurarOriginal(id);
  }
}

@Module({
  controllers: [LogisticaController, RotasController],
  providers: [
    RotasService,
    GeoService,
    { provide: GEO_PROVIDER, inject: [ENV], useFactory: (env: Env) => criarGeoProvider(env) },
  ],
})
export class RotasModule {}
