// Pipeline de planejamento semanal como funções puras: previsão → candidatos → matriz →
// otimização → rotas. A geografia (distâncias e trajeto) entra por uma porta, `FonteGeo`;
// o armazenamento e o HTTP ficam fora do core.
import { format, parseISO, startOfWeek, subMonths } from 'date-fns';
import { matrizEstimada, type Matriz } from './geo';
import { otimizar, VERSAO_OTIMIZADOR, type ParadaFixa } from './otimizador';
import { classificar, ModeloIntervalo, type ModeloRecompra } from './previsao';
import { economiaAtiva, montarDia, parametrosDe, somarMetricas, type CandidatoRota, type ContextoRota, type InfoParada } from './rota';
import type {
  AlteracaoPlano, Cliente, ConfigLogistica, DiaPlano, GeoPonto, MetricasRota, NaoAtribuido, Pedido, PlanoRota,
  PrevisaoRecompra, Produto,
} from './types';

/** Histórico de vendas considerado na previsão. */
export const MESES_HISTORICO = 18;
/** Candidatos guardados no plano para exibição (os demais podem ser incluídos manualmente). */
export const MAX_LISTADOS = 120;
export const FABRICA_ID = '__fabrica__';

export const LOGISTICA_PADRAO: ConfigLogistica = {
  fabrica: { nome: 'Fábrica', endereco: '', lat: null, lng: null },
  destinoFinal: 'fabrica',
  veiculo: { nome: 'Caminhão', capacidadeKg: null, duracaoMaxMin: null, horaSaida: '07:00', tempoParadaMin: 20 },
  custos: { porKm: null, porHora: null, fixoViagem: null },
  estrategia: 'equilibrada',
  toleranciaDias: 3,
  velocidadeMediaKmh: 60,
  maxCandidatos: 40,
};

/** Violação de regra de negócio (a API traduz para HTTP 400). */
export class ErroRegra extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ErroRegra';
  }
}

export type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] };

/** Matriz usada no plano: `ids[0]` é a fábrica; os demais são clientes, na ordem dos pontos. */
export interface MatrizPlano extends Matriz {
  ids: string[];
}

/** Plano completo, com a matriz usada (reprodutibilidade, sem nova chamada ao mapa). */
export type PlanoDoc = PlanoRota & { matriz: MatrizPlano };

export interface DadosComerciais {
  clientes: Cliente[];
  pedidos: Pedido[];
  produtos: Produto[];
}

export interface MatrizComFonte {
  matriz: Matriz;
  fonte: 'ors' | 'estimativa';
  alerta: string | null;
}

/** Porta de geografia: distâncias entre pontos e trajeto para o mapa. */
export interface FonteGeo {
  matriz(pontos: GeoPonto[], velocidadeKmh: number): Promise<MatrizComFonte>;
  trajeto(pontos: GeoPonto[]): Promise<[number, number][] | null>;
}

/** Estimativa em linha reta × fator de sinuosidade; sem trajeto detalhado. */
export const geoEstimado: FonteGeo = {
  matriz: async (pontos, velocidadeKmh) => ({ matriz: matrizEstimada(pontos, velocidadeKmh), fonte: 'estimativa', alerta: null }),
  trajeto: async () => null,
};

const ORDEM_PRIORIDADE = { alta: 0, intermediaria: 1, baixa: 2 } as const;

/** dd/MM */
export const diaCurto = (dia: string) => format(parseISO(dia), 'dd/MM');
export const semanaDe = (dia: string) => format(startOfWeek(parseISO(dia), { weekStartsOn: 1 }), 'yyyy-MM-dd');

export function mesclarConfig(base: ConfigLogistica, patch: DeepPartial<ConfigLogistica>): ConfigLogistica {
  return {
    ...base,
    ...patch,
    fabrica: { ...base.fabrica, ...patch.fabrica },
    veiculo: { ...base.veiculo, ...patch.veiculo },
    custos: { ...base.custos, ...patch.custos },
  } as ConfigLogistica;
}

export function exigirFabrica(config: ConfigLogistica): void {
  if (config.fabrica.lat == null || config.fabrica.lng == null) {
    throw new ErroRegra('Configure a localização da fábrica (PUT /api/logistica/config) antes de planejar rotas.');
  }
}

export function validarDias(dias: string[]): string[] {
  const unicos = [...new Set(dias)].sort();
  if (!unicos.length) throw new ErroRegra('Selecione ao menos um dia.');
  if (new Set(unicos.map(semanaDe)).size > 1) {
    throw new ErroRegra('Os dias selecionados devem ser da mesma semana (segunda a domingo).');
  }
  return unicos;
}

export function exigirDiaDoPlano(doc: Pick<PlanoRota, 'diasSelecionados'>, dia: string): void {
  if (!doc.diasSelecionados.includes(dia)) throw new ErroRegra(`O dia ${dia} não está selecionado neste planejamento.`);
}

/** Previsão de todos os clientes ativos (ou só de `apenas`), classificada para os dias informados. */
export function preverClientes(
  dados: DadosComerciais,
  dias: string[],
  config: ConfigLogistica,
  opcoes: { apenas?: string[]; referencia?: Date; modelo?: ModeloRecompra } = {},
): PrevisaoRecompra[] {
  const referencia = opcoes.referencia ?? new Date();
  const modelo = opcoes.modelo ?? new ModeloIntervalo();
  const { apenas } = opcoes;
  const desde = subMonths(referencia, MESES_HISTORICO).toISOString();
  const porCliente = new Map<string, Pedido[]>();
  for (const p of dados.pedidos) {
    if (!p.clienteId || p.emissao < desde) continue;
    porCliente.set(p.clienteId, [...(porCliente.get(p.clienteId) ?? []), p]);
  }
  const mapaProdutos = new Map(dados.produtos.map((p) => [p.id, p]));
  return dados.clientes
    .filter((c) => (apenas ? apenas.includes(c.id) : !c.bloqueado))
    .map((cliente) => {
      const p = modelo.prever({ cliente, pedidos: porCliente.get(cliente.id) ?? [], produtos: mapaProdutos, referencia });
      const { prioridade, diasCompativeis } = classificar(p, dias, config.toleranciaDias);
      return { ...p, prioridade, diasCompativeis };
    })
    .sort(
      (a, b) =>
        ORDEM_PRIORIDADE[a.prioridade] - ORDEM_PRIORIDADE[b.prioridade] ||
        b.diasCompativeis.length - a.diasCompativeis.length ||
        (a.dataProvavel ?? '9999').localeCompare(b.dataProvavel ?? '9999') ||
        a.clienteId.localeCompare(b.clienteId),
    );
}

export function contexto(doc: Pick<PlanoDoc, 'diasSelecionados' | 'candidatos' | 'matriz' | 'parametros'>): ContextoRota {
  const config = doc.parametros.config;
  const candidatos = new Map<string, CandidatoRota>();
  for (const p of doc.candidatos) {
    const ponto = doc.matriz.ids.indexOf(p.clienteId);
    if (ponto < 1) continue;
    candidatos.set(p.clienteId, {
      clienteId: p.clienteId,
      clienteNome: p.clienteNome,
      ponto,
      pesoKg: p.pesoEstKg,
      valor: p.valorEst,
      margem: p.margemEst,
      prioridade: p.prioridade,
      afinidade: classificar(p, doc.diasSelecionados, config.toleranciaDias).afinidade,
    });
  }
  return { matriz: doc.matriz, parametros: parametrosDe(config), candidatos };
}

export const rotasDe = (doc: Pick<PlanoRota, 'dias'>): Record<string, string[]> =>
  Object.fromEntries(doc.dias.map((d) => [d.data, d.paradas.map((p) => p.clienteId)]));
export const sequencia = (doc: Pick<PlanoRota, 'dias'>, dia: string): string[] =>
  doc.dias.find((d) => d.data === dia)?.paradas.map((p) => p.clienteId) ?? [];
export const diaDe = (doc: Pick<PlanoRota, 'dias'>, clienteId: string): string | null =>
  doc.dias.find((d) => d.paradas.some((p) => p.clienteId === clienteId))?.data ?? null;
export const infoParadas = (doc: Pick<PlanoRota, 'dias'>): Map<string, InfoParada> =>
  new Map<string, InfoParada>(doc.dias.flatMap((d) => d.paradas.map((p) => [p.clienteId, { origem: p.origem, fixado: p.fixado }] as const)));

export function registrar(
  doc: Pick<PlanoRota, 'alteracoes'>,
  por: string,
  a: Omit<AlteracaoPlano, 'em' | 'por'>,
  agora: string = new Date().toISOString(),
): AlteracaoPlano[] {
  return [...doc.alteracoes, { em: agora, por, ...a }].slice(-200);
}

const ORDEM_MOTIVO = ['capacidade', 'duracao_maxima', 'desvio_alto', 'sem_localizacao', 'limite_candidatos', 'fora_da_janela', 'dia_removido', 'removido_manual', 'confianca_insuficiente'];
export function ordenarNaoAtribuidos(l: NaoAtribuido[]): NaoAtribuido[] {
  return [...new Map(l.map((n) => [n.clienteId, n])).values()].sort(
    (a, b) => ORDEM_MOTIVO.indexOf(a.motivo) - ORDEM_MOTIVO.indexOf(b.motivo) || a.clienteNome.localeCompare(b.clienteNome, 'pt-BR'),
  );
}

export function alertasDoPlano(doc: Pick<PlanoDoc, 'fonteDistancias' | 'alertas' | 'parametros'>, ctx: ContextoRota, dias: DiaPlano[]): string[] {
  const config = doc.parametros.config;
  const alertas = (doc.alertas ?? []).filter((a) => a.startsWith('Serviço de mapas'));
  if (doc.fonteDistancias === 'estimativa' && !alertas.length) {
    alertas.push('Distâncias e tempos estimados em linha reta (serviço de mapas não configurado). Use como referência aproximada.');
  }
  if (!economiaAtiva(config.custos)) alertas.push('Custos da viagem não configurados: a viabilidade econômica não foi avaliada, só a logística.');
  if (config.veiculo.capacidadeKg == null) alertas.push('Capacidade do veículo não configurada: a carga não foi limitada.');
  const usados = dias.flatMap((d) => d.paradas.map((p) => p.clienteId));
  const semMargem = usados.filter((id) => ctx.candidatos.get(id)?.margem == null).length;
  if (economiaAtiva(config.custos) && semMargem) alertas.push(`${semMargem} parada(s) sem margem estimada (produtos sem custo cadastrado): o resultado econômico fica incompleto.`);
  if (!usados.length) alertas.push('Nenhum cliente com recompra prevista e localização compatível com os dias selecionados.');
  if (dias.some((d) => d.metricas.excedeCapacidade || d.metricas.excedeDuracao)) {
    alertas.push('Há viagens que excedem a capacidade ou a jornada por causa de inclusões manuais.');
  }
  return alertas;
}

export async function montarMatriz(
  geo: FonteGeo,
  config: ConfigLogistica,
  candidatos: PrevisaoRecompra[],
): Promise<{ matriz: MatrizPlano; fonte: 'ors' | 'estimativa'; alerta: string | null }> {
  const comLocal = candidatos.filter((c) => c.localizacao);
  const pontos: GeoPonto[] = [{ lat: config.fabrica.lat!, lng: config.fabrica.lng! }, ...comLocal.map((c) => c.localizacao!)];
  const r = await geo.matriz(pontos, config.velocidadeMediaKmh);
  return { matriz: { ids: [FABRICA_ID, ...comLocal.map((c) => c.clienteId)], ...r.matriz }, fonte: r.fonte, alerta: r.alerta };
}

/** Remonta dias, métricas, totais e alertas; reaproveita o trajeto de dias que não mudaram. */
export async function recalcular(
  geo: FonteGeo,
  doc: Pick<PlanoDoc, 'diasSelecionados' | 'candidatos' | 'matriz' | 'parametros' | 'fonteDistancias' | 'alertas'>,
  rotas: Record<string, string[]>,
  info: Map<string, InfoParada>,
  anteriores: DiaPlano[],
): Promise<{ dias: DiaPlano[]; totais: MetricasRota; alertas: string[] }> {
  const ctx = contexto(doc);
  const config = doc.parametros.config;
  const fabrica = { lat: config.fabrica.lat!, lng: config.fabrica.lng! };
  const dias: DiaPlano[] = [];
  for (const data of [...doc.diasSelecionados].sort()) {
    const seq = rotas[data] ?? [];
    const antes = anteriores.find((d) => d.data === data);
    const igual = antes && antes.paradas.map((p) => p.clienteId).join() === seq.join();
    let geometria = igual ? antes.geometria : null;
    if (!igual && seq.length) {
      const pontos = [fabrica, ...seq.map((id) => doc.candidatos.find((c) => c.clienteId === id)!.localizacao!)];
      if (config.destinoFinal === 'fabrica') pontos.push(fabrica);
      geometria = await geo.trajeto(pontos);
    }
    dias.push(montarDia(ctx, data, seq, info, geometria));
  }
  const totais = somarMetricas(dias.map((d) => d.metricas), config.veiculo.capacidadeKg);
  return { dias, totais, alertas: alertasDoPlano(doc, ctx, dias) };
}

export interface EntradaPlanejamento {
  dados: DadosComerciais;
  dias: string[];
  config: ConfigLogistica;
  fixas: ParadaFixa[];
  info: Map<string, InfoParada>;
  excluidos: string[];
  /** Candidatos de uma versão anterior do plano (mantidos para restaurar a sugestão original). */
  anteriores: PrevisaoRecompra[];
  anterior?: Pick<PlanoRota, 'dias'>;
  geo: FonteGeo;
  modelo?: ModeloRecompra;
  referencia?: Date;
  agora?: string;
}

export type PlanoCalculado = Pick<
  PlanoDoc,
  'semanaInicio' | 'diasSelecionados' | 'dias' | 'naoAtribuidos' | 'candidatos' | 'excluidos' | 'totais' | 'fonteDistancias' | 'alertas' | 'parametros' | 'matriz'
>;

/** Pipeline completo: previsão → candidatos → matriz → otimização → rotas. */
export async function planejarSemana(e: EntradaPlanejamento): Promise<PlanoCalculado> {
  const { dias, config, geo } = e;
  const modelo = e.modelo ?? new ModeloIntervalo();
  const referencia = e.referencia ?? new Date();
  const agora = e.agora ?? new Date().toISOString();

  const todas = preverClientes(e.dados, dias, config, { referencia, modelo });
  const fixos = new Set(e.fixas.map((f) => f.clienteId));
  const excluidos = new Set(e.excluidos);
  const relevantes = todas.filter((p) => p.prioridade !== 'baixa' || fixos.has(p.clienteId));

  const naoAtribuidos: NaoAtribuido[] = [];
  const livres: string[] = [];
  for (const p of relevantes) {
    if (fixos.has(p.clienteId) || excluidos.has(p.clienteId) || !p.diasCompativeis.length) continue;
    if (!p.localizacao) {
      naoAtribuidos.push({ clienteId: p.clienteId, clienteNome: p.clienteNome, motivo: 'sem_localizacao', detalhe: 'Cliente sem pino no mapa: posicione-o no cadastro para entrar na rota.' });
    } else if (livres.length >= config.maxCandidatos) {
      naoAtribuidos.push({ clienteId: p.clienteId, clienteNome: p.clienteNome, motivo: 'limite_candidatos', detalhe: `Acima do limite de ${config.maxCandidatos} clientes sugeridos por planejamento.` });
    } else livres.push(p.clienteId);
  }
  // Intermediários fora da janela aparecem na lista para contato, mas não entram na rota.
  for (const p of relevantes) {
    if (!p.diasCompativeis.length && !fixos.has(p.clienteId) && !excluidos.has(p.clienteId)) {
      naoAtribuidos.push({ clienteId: p.clienteId, clienteNome: p.clienteNome, motivo: 'fora_da_janela', detalhe: 'Recompra prevista perto, mas fora dos dias selecionados: vale um contato antecipado.' });
    }
  }

  const atuais = new Map(todas.map((p) => [p.clienteId, p]));
  const necessarios = new Set([...livres, ...fixos]);
  const candidatos = [
    ...relevantes.slice(0, MAX_LISTADOS),
    ...[...necessarios].filter((id) => !relevantes.slice(0, MAX_LISTADOS).some((p) => p.clienteId === id)).map((id) => atuais.get(id)!).filter(Boolean),
  ];
  // Mantém candidatos antigos (ex.: da sugestão original) que não estão mais na lista.
  for (const p of e.anteriores) if (!candidatos.some((c) => c.clienteId === p.clienteId)) candidatos.push(atuais.get(p.clienteId) ?? p);

  const m = await montarMatriz(geo, config, candidatos);
  const parametros = { config, versaoModelo: modelo.versao, versaoOtimizador: VERSAO_OTIMIZADOR, geradoEm: agora };
  const doc = { diasSelecionados: dias, candidatos, matriz: m.matriz, parametros, fonteDistancias: m.fonte } as PlanoDoc;
  const ctx = contexto(doc);
  const fixas = e.fixas.filter((f) => ctx.candidatos.has(f.clienteId));
  const r = otimizar(ctx, { dias, fixas, livres: livres.filter((id) => ctx.candidatos.has(id)) });
  naoAtribuidos.push(...r.naoAtribuidos.map((n) => ({ ...n, clienteNome: ctx.candidatos.get(n.clienteId)!.clienteNome })));
  const base = { ...doc, alertas: m.alerta ? [m.alerta] : [] } as PlanoDoc;
  const recalculado = await recalcular(geo, base, r.rotas, e.info, e.anterior?.dias ?? []);
  return {
    semanaInicio: semanaDe(dias[0]),
    diasSelecionados: dias,
    candidatos,
    matriz: m.matriz,
    parametros,
    fonteDistancias: m.fonte,
    ...recalculado,
    naoAtribuidos: ordenarNaoAtribuidos(naoAtribuidos),
    excluidos: e.excluidos,
  };
}

/** O plano exposto pela API não carrega a matriz (pode ser grande). */
export function publico({ matriz: _m, ...plano }: PlanoDoc): PlanoRota {
  return plano;
}
