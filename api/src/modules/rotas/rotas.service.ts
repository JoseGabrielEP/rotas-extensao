import { ConflictException, Injectable } from '@nestjs/common';
import {
  LOGISTICA_PADRAO,
  ModeloIntervalo,
  USUARIO_DEMO,
  avaliarInclusao,
  contexto,
  diaCurto,
  diaDe,
  doisOpt,
  exigirDiaDoPlano,
  exigirFabrica,
  infoParadas,
  melhorInsercao,
  mesclarConfig,
  montarMatriz,
  planejarSemana,
  preverClientes,
  publico,
  recalcular,
  registrar,
  rotasDe,
  semanaDe,
  sequencia,
  validarDias,
  type AlteracaoPlano,
  type ConfigLogistica,
  type DadosComerciais,
  type DeepPartial,
  type FonteGeo,
  type ImpactoInclusao,
  type InfoParada,
  type ModeloRecompra,
  type NaoAtribuido,
  type ParadaFixa,
  type PlanoDoc,
  type PlanoRota,
  type PlanoRotaResumo,
  type PrevisaoRecompra,
} from '@rotas-extensao/core';
import { badRequest, notFound } from '../../common/http/errors';
import { nowIso } from '../../common/http/query';
import { CONFIG_LOGISTICA, MemoriaStore } from '../../common/store/memoria.store';
import { GeoService } from './geo/geo.service';

@Injectable()
export class RotasService {
  /** Trocar o modelo de previsão é trocar esta instância. */
  private readonly modelo: ModeloRecompra = new ModeloIntervalo();
  /** A porta de geografia do core, ligada ao serviço de mapas (ou à estimativa). */
  private readonly fonteGeo: FonteGeo;

  constructor(
    private readonly store: MemoriaStore,
    geo: GeoService,
  ) {
    this.fonteGeo = { matriz: (p, v) => geo.matriz(p, v), trajeto: (p) => geo.trajeto(p) };
  }

  /* Configuração ----------------------------------------------------------- */

  async config(): Promise<ConfigLogistica> {
    const salvo = await this.store.getConfig<DeepPartial<ConfigLogistica>>(CONFIG_LOGISTICA);
    return mesclarConfig(LOGISTICA_PADRAO, salvo ?? {});
  }

  async salvarConfig(patch: DeepPartial<ConfigLogistica>) {
    return this.store.saveConfig(CONFIG_LOGISTICA, mesclarConfig(await this.config(), patch));
  }

  /* Previsão ---------------------------------------------------------------- */

  private async dados(): Promise<DadosComerciais> {
    const [clientes, pedidos, produtos] = await Promise.all([this.store.clientes.list(), this.store.pedidos.list(), this.store.produtos.list()]);
    return { clientes, pedidos, produtos };
  }

  /** Previsão de todos os clientes ativos, classificada para os dias informados. */
  async previsoes(dias: string[], config: ConfigLogistica, apenas?: string[]): Promise<PrevisaoRecompra[]> {
    return preverClientes(await this.dados(), dias, config, { apenas, modelo: this.modelo });
  }

  /* Planos ------------------------------------------------------------------ */

  async listar(): Promise<PlanoRotaResumo[]> {
    const docs = await this.store.planos.list();
    return docs
      .sort((a, b) => b.semanaInicio.localeCompare(a.semanaInicio) || b.criadoEm.localeCompare(a.criadoEm))
      .map(({ id, nome, semanaInicio, diasSelecionados, totais, status, criadoEm, atualizadoEm }) => ({
        id, nome, semanaInicio, diasSelecionados, totais, status, criadoEm, atualizadoEm,
      }));
  }

  async obter(id: string): Promise<PlanoRota> {
    return publico(await this.doc(id));
  }

  async excluir(id: string) {
    await this.doc(id);
    await this.store.planos.delete(id);
  }

  async atualizar(id: string, patch: { nome?: string; status?: PlanoRota['status']; observacoes?: string }) {
    await this.doc(id);
    return publico((await this.store.planos.update(id, { ...patch, atualizadoEm: nowIso() }))!);
  }

  async criar(body: { nome?: string; dias: string[]; estrategia?: ConfigLogistica['estrategia'] }): Promise<PlanoRota> {
    const dias = validarDias(body.dias);
    const config = await this.config();
    if (body.estrategia) config.estrategia = body.estrategia;
    exigirFabrica(config);
    const plano = await planejarSemana({
      dados: await this.dados(),
      dias,
      config,
      fixas: [],
      info: new Map(),
      excluidos: [],
      anteriores: [],
      geo: this.fonteGeo,
      modelo: this.modelo,
    });
    const agora = nowIso();
    const doc: Omit<PlanoDoc, 'id'> = {
      ...plano,
      nome: body.nome || `Semana de ${diaCurto(plano.semanaInicio)}`,
      original: { dias: plano.dias, naoAtribuidos: plano.naoAtribuidos },
      alteracoes: [],
      status: 'rascunho',
      observacoes: '',
      criadoPor: USUARIO_DEMO,
      criadoEm: agora,
      atualizadoEm: agora,
    };
    return publico(await this.store.planos.create(doc));
  }

  /** Reotimiza mantendo paradas fixadas e exclusões manuais; aceita outra seleção de dias. */
  async replanejar(id: string, body: { dias?: string[] }): Promise<PlanoRota> {
    const doc = await this.doc(id);
    const dias = validarDias(body.dias ?? doc.diasSelecionados);
    const config = { ...(await this.config()), estrategia: doc.parametros.config.estrategia };
    exigirFabrica(config);
    const fixas: ParadaFixa[] = [];
    const info = new Map<string, InfoParada>();
    const foraDosDias: NaoAtribuido[] = [];
    for (const d of doc.dias) {
      for (const p of d.paradas) {
        if (!p.fixado) continue;
        if (dias.includes(d.data)) {
          fixas.push({ clienteId: p.clienteId, dia: d.data });
          info.set(p.clienteId, { origem: p.origem, fixado: true });
        } else {
          foraDosDias.push({ clienteId: p.clienteId, clienteNome: p.clienteNome, motivo: 'dia_removido', detalhe: `Estava fixado em ${diaCurto(d.data)}, que saiu do planejamento.` });
        }
      }
    }
    const plano = await planejarSemana({
      dados: await this.dados(),
      dias,
      config,
      fixas,
      info,
      excluidos: doc.excluidos,
      anteriores: doc.candidatos,
      anterior: doc,
      geo: this.fonteGeo,
      modelo: this.modelo,
    });
    plano.naoAtribuidos.push(...foraDosDias.filter((n) => !plano.naoAtribuidos.some((x) => x.clienteId === n.clienteId)));
    const alteracoes = registrar(doc, USUARIO_DEMO, { acao: 'replanejar', clienteId: null, de: null, para: dias.join(',') });
    return this.salvar(id, { ...plano, alteracoes });
  }

  async restaurarOriginal(id: string): Promise<PlanoRota> {
    const doc = await this.doc(id);
    const rotas = Object.fromEntries(doc.original.dias.map((d) => [d.data, d.paradas.map((p) => p.clienteId)]));
    const info = new Map(doc.original.dias.flatMap((d) => d.paradas.map((p) => [p.clienteId, { origem: p.origem, fixado: p.fixado }] as const)));
    const dias = doc.original.dias.map((d) => d.data);
    const base = { ...doc, diasSelecionados: dias, semanaInicio: semanaDe(dias[0]) };
    const recalculado = await recalcular(this.fonteGeo, base, rotas, info, doc.original.dias);
    return this.salvar(id, {
      ...recalculado,
      diasSelecionados: dias,
      semanaInicio: base.semanaInicio,
      naoAtribuidos: doc.original.naoAtribuidos,
      excluidos: [],
      alteracoes: registrar(doc, USUARIO_DEMO, { acao: 'restaurar', clienteId: null, de: null, para: null }),
    });
  }

  async simular(id: string, body: { clienteId: string; dia: string }): Promise<ImpactoInclusao> {
    const doc = await this.doc(id);
    exigirDiaDoPlano(doc, body.dia);
    const atualizado = await this.garantirCliente(doc, body.clienteId);
    const jaAtribuidoEm = diaDe(atualizado, body.clienteId);
    if (jaAtribuidoEm === body.dia) badRequest('O cliente já está na rota deste dia.');
    const ctx = contexto(atualizado);
    return avaliarInclusao(ctx, { clienteId: body.clienteId, dia: body.dia, seqAtual: sequencia(atualizado, body.dia), jaAtribuidoEm });
  }

  /** Inclusão manual. Com o cliente já em outro dia, exige `mover` (exclusividade semanal). */
  async incluir(id: string, body: { clienteId: string; dia: string; mover: boolean }): Promise<PlanoRota> {
    const doc = await this.garantirCliente(await this.doc(id), body.clienteId);
    exigirDiaDoPlano(doc, body.dia);
    const atual = diaDe(doc, body.clienteId);
    if (atual === body.dia) badRequest('O cliente já está na rota deste dia.');
    if (atual && !body.mover) {
      throw new ConflictException({
        message: `O cliente já está planejado para ${diaCurto(atual)}. Confirme a transferência (mover: true) para trocá-lo de dia.`,
        details: { diaAtual: atual },
      });
    }
    const info = infoParadas(doc);
    info.set(body.clienteId, { origem: info.get(body.clienteId)?.origem ?? 'manual', fixado: true });
    return this.aplicarMudanca(doc, body.clienteId, atual, body.dia, info, atual ? 'mover' : 'incluir');
  }

  async atualizarParada(id: string, clienteId: string, body: { fixado?: boolean; dia?: string }): Promise<PlanoRota> {
    const doc = await this.doc(id);
    const atual = diaDe(doc, clienteId) ?? notFound('Parada');
    const info = infoParadas(doc);
    if (body.dia && body.dia !== atual) {
      exigirDiaDoPlano(doc, body.dia);
      info.set(clienteId, { origem: info.get(clienteId)!.origem, fixado: body.fixado ?? true });
      return this.aplicarMudanca(doc, clienteId, atual, body.dia, info, 'mover');
    }
    if (body.fixado === undefined) return publico(doc);
    info.set(clienteId, { ...info.get(clienteId)!, fixado: body.fixado });
    const rotas = rotasDe(doc);
    const recalculado = await recalcular(this.fonteGeo, doc, rotas, info, doc.dias);
    return this.salvar(doc.id, {
      ...recalculado,
      alteracoes: registrar(doc, USUARIO_DEMO, { acao: body.fixado ? 'fixar' : 'desafixar', clienteId, de: atual, para: atual }),
    });
  }

  async removerParada(id: string, clienteId: string): Promise<PlanoRota> {
    const doc = await this.doc(id);
    const atual = diaDe(doc, clienteId) ?? notFound('Parada');
    const ctx = contexto(doc);
    const rotas = rotasDe(doc);
    rotas[atual] = doisOpt(ctx, rotas[atual].filter((x) => x !== clienteId));
    const recalculado = await recalcular(this.fonteGeo, doc, rotas, infoParadas(doc), doc.dias);
    const nome = ctx.candidatos.get(clienteId)?.clienteNome ?? clienteId;
    return this.salvar(doc.id, {
      ...recalculado,
      naoAtribuidos: [
        ...doc.naoAtribuidos.filter((n) => n.clienteId !== clienteId),
        { clienteId, clienteNome: nome, motivo: 'removido_manual', detalhe: `Removido manualmente de ${diaCurto(atual)}.` },
      ],
      excluidos: [...new Set([...doc.excluidos, clienteId])],
      alteracoes: registrar(doc, USUARIO_DEMO, { acao: 'remover', clienteId, de: atual, para: null }),
    });
  }

  /* Internos ---------------------------------------------------------------- */

  private async doc(id: string): Promise<PlanoDoc> {
    return (await this.store.planos.get(id)) ?? notFound('Planejamento');
  }

  private async salvar(id: string, patch: Partial<PlanoDoc>): Promise<PlanoRota> {
    return publico((await this.store.planos.update(id, { ...patch, atualizadoEm: nowIso() }))!);
  }

  /** Move/inclui `clienteId` em `para` (removendo de `de`) e recalcula os dias afetados. */
  private async aplicarMudanca(
    doc: PlanoDoc,
    clienteId: string,
    de: string | null,
    para: string,
    info: Map<string, InfoParada>,
    acao: AlteracaoPlano['acao'],
  ): Promise<PlanoRota> {
    const ctx = contexto(doc);
    const rotas = rotasDe(doc);
    if (de) rotas[de] = doisOpt(ctx, rotas[de].filter((x) => x !== clienteId));
    rotas[para] = doisOpt(ctx, melhorInsercao(ctx, rotas[para], clienteId).seq);
    const recalculado = await recalcular(this.fonteGeo, doc, rotas, info, doc.dias);
    return this.salvar(doc.id, {
      ...recalculado,
      naoAtribuidos: doc.naoAtribuidos.filter((n) => n.clienteId !== clienteId),
      excluidos: doc.excluidos.filter((x) => x !== clienteId),
      alteracoes: registrar(doc, USUARIO_DEMO, { acao, clienteId, de, para }),
    });
  }

  /** Garante previsão e ponto na matriz para um cliente incluído manualmente. */
  private async garantirCliente(doc: PlanoDoc, clienteId: string): Promise<PlanoDoc> {
    if (doc.matriz.ids.includes(clienteId)) return doc;
    const cliente = (await this.store.clientes.get(clienteId)) ?? notFound('Cliente');
    if (!cliente.localizacao) badRequest('Cliente sem localização (sem pino no mapa): não é possível incluí-lo na rota.');
    const config = doc.parametros.config;
    const [previsao] = await this.previsoes(doc.diasSelecionados, config, [clienteId]);
    const candidatos = [...doc.candidatos.filter((c) => c.clienteId !== clienteId), previsao];
    const m = await montarMatriz(this.fonteGeo, config, candidatos);
    const fonte = doc.fonteDistancias === 'estimativa' || m.fonte === 'estimativa' ? 'estimativa' : 'ors';
    const atualizado = { ...doc, candidatos, matriz: m.matriz, fonteDistancias: fonte } as PlanoDoc;
    await this.store.planos.update(doc.id, { candidatos, matriz: m.matriz, fonteDistancias: fonte });
    return atualizado;
  }
}
