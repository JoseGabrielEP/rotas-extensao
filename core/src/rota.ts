// Avaliação de uma sequência de paradas: percurso, jornada, carga, custo e margem.
// Receita, margem de contribuição e resultado são grandezas diferentes:
// - valorEst: receita estimada do pedido (preço praticado, sem IPI/frete);
// - margemEst: receita − custo dos produtos (CMV);
// - resultado da rota: Σ margem − custo variável da viagem.
import { addMinutes, format, parse } from 'date-fns';
import type { ConfigLogistica, DiaPlano, EstrategiaRota, MetricasRota, ParadaRota, PrioridadeCandidato } from './types';
import type { Matriz } from './geo';

export type Custos = ConfigLogistica['custos'];

export interface ParametrosRota {
  destinoFinal: ConfigLogistica['destinoFinal'];
  capacidadeKg: number | null;
  duracaoMaxMin: number | null;
  tempoParadaMin: number;
  horaSaida: string;
  custos: Custos;
  estrategia: EstrategiaRota;
}

export const parametrosDe = (c: ConfigLogistica): ParametrosRota => ({
  destinoFinal: c.destinoFinal,
  capacidadeKg: c.veiculo.capacidadeKg,
  duracaoMaxMin: c.veiculo.duracaoMaxMin,
  tempoParadaMin: c.veiculo.tempoParadaMin,
  horaSaida: c.veiculo.horaSaida,
  custos: c.custos,
  estrategia: c.estrategia,
});

/** Cliente que pode entrar numa rota. `ponto` é o índice na matriz (0 = fábrica). */
export interface CandidatoRota {
  clienteId: string;
  clienteNome: string;
  ponto: number;
  pesoKg: number | null;
  valor: number | null;
  margem: number | null;
  prioridade: PrioridadeCandidato;
  /** Dias permitidos na atribuição automática, com a afinidade (0–1) de cada um. */
  afinidade: Record<string, number>;
}

export interface ContextoRota {
  matriz: Matriz;
  parametros: ParametrosRota;
  candidatos: Map<string, CandidatoRota>;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** A análise econômica só existe com algum custo variável de transporte cadastrado. */
export const economiaAtiva = (c: Custos) => c.porKm != null || c.porHora != null;

export function custoViagem(c: Custos, distM: number, duracaoS: number, paradas: number): number | null {
  if (!economiaAtiva(c)) return null;
  if (!paradas) return 0;
  return round2((c.porKm ?? 0) * (distM / 1000) + (c.porHora ?? 0) * (duracaoS / 3600) + (c.fixoViagem ?? 0));
}

export interface Percurso {
  distM: number;
  /** Deslocamento + tempo nas paradas. */
  duracaoS: number;
  trechos: { distM: number; durS: number }[];
}

export function percurso(ctx: ContextoRota, seq: string[]): Percurso {
  const { distM: d, durS: t } = ctx.matriz;
  const trechos: Percurso['trechos'] = [];
  let anterior = 0;
  for (const id of seq) {
    const p = ctx.candidatos.get(id)!.ponto;
    trechos.push({ distM: d[anterior][p], durS: t[anterior][p] });
    anterior = p;
  }
  let distM = trechos.reduce((s, x) => s + x.distM, 0);
  let durS = trechos.reduce((s, x) => s + x.durS, 0);
  if (seq.length && ctx.parametros.destinoFinal === 'fabrica') {
    distM += d[anterior][0];
    durS += t[anterior][0];
  }
  return { distM, duracaoS: durS + seq.length * ctx.parametros.tempoParadaMin * 60, trechos };
}

export function pesoTotal(ctx: ContextoRota, seq: string[]) {
  const pesos = seq.map((id) => ctx.candidatos.get(id)!.pesoKg);
  return { kg: round2(pesos.reduce<number>((s, p) => s + (p ?? 0), 0)), desconhecido: pesos.filter((p) => p == null).length };
}

export function viabilidade(ctx: ContextoRota, seq: string[], rota = percurso(ctx, seq)) {
  const { capacidadeKg, duracaoMaxMin } = ctx.parametros;
  return {
    excedeCapacidade: capacidadeKg != null && pesoTotal(ctx, seq).kg > capacidadeKg,
    excedeDuracao: duracaoMaxMin != null && rota.duracaoS > duracaoMaxMin * 60,
  };
}

export function metricas(ctx: ContextoRota, seq: string[]): MetricasRota {
  const rota = percurso(ctx, seq);
  const peso = pesoTotal(ctx, seq);
  const margens = seq.map((id) => ctx.candidatos.get(id)!.margem);
  const margem = margens.every((m) => m != null) ? round2(margens.reduce<number>((s, m) => s + m!, 0)) : null;
  const custo = custoViagem(ctx.parametros.custos, rota.distM, rota.duracaoS, seq.length);
  const { capacidadeKg } = ctx.parametros;
  return {
    paradas: seq.length,
    distanciaM: Math.round(rota.distM),
    duracaoS: Math.round(rota.duracaoS),
    pesoKg: peso.kg,
    pesoDesconhecido: peso.desconhecido,
    ocupacaoPercent: capacidadeKg ? Math.round((peso.kg / capacidadeKg) * 1000) / 10 : null,
    ...viabilidade(ctx, seq, rota),
    custo,
    margem,
    resultado: custo != null && margem != null ? round2(margem - custo) : null,
  };
}

export function somarMetricas(lista: MetricasRota[], capacidadeKg: number | null): MetricasRota {
  const soma = (f: (m: MetricasRota) => number) => lista.reduce((s, m) => s + f(m), 0);
  const somaNula = (f: (m: MetricasRota) => number | null) =>
    lista.every((m) => f(m) != null) ? round2(lista.reduce((s, m) => s + f(m)!, 0)) : null;
  const usadas = lista.filter((m) => m.paradas > 0).length;
  const pesoKg = round2(soma((m) => m.pesoKg));
  return {
    paradas: soma((m) => m.paradas),
    distanciaM: soma((m) => m.distanciaM),
    duracaoS: soma((m) => m.duracaoS),
    pesoKg,
    pesoDesconhecido: soma((m) => m.pesoDesconhecido),
    ocupacaoPercent: capacidadeKg && usadas ? Math.round((pesoKg / (capacidadeKg * usadas)) * 1000) / 10 : null,
    excedeCapacidade: lista.some((m) => m.excedeCapacidade),
    excedeDuracao: lista.some((m) => m.excedeDuracao),
    custo: somaNula((m) => m.custo),
    margem: somaNula((m) => m.margem),
    resultado: somaNula((m) => m.resultado),
  };
}

export type InfoParada = Pick<ParadaRota, 'origem' | 'fixado'>;

export function montarDia(
  ctx: ContextoRota,
  data: string,
  seq: string[],
  info: Map<string, InfoParada>,
  geometria: DiaPlano['geometria'] = null,
): DiaPlano {
  const { trechos } = percurso(ctx, seq);
  let relogio = parse(ctx.parametros.horaSaida, 'HH:mm', new Date(2000, 0, 1));
  const valido = !Number.isNaN(relogio.getTime());
  const paradas: ParadaRota[] = seq.map((id, i) => {
    const c = ctx.candidatos.get(id)!;
    relogio = addMinutes(relogio, Math.round(trechos[i].durS / 60));
    const chegadaEst = valido ? format(relogio, 'HH:mm') : null;
    relogio = addMinutes(relogio, ctx.parametros.tempoParadaMin);
    return {
      clienteId: id,
      clienteNome: c.clienteNome,
      ordem: i + 1,
      origem: info.get(id)?.origem ?? 'sugerido',
      fixado: info.get(id)?.fixado ?? false,
      pesoEstKg: c.pesoKg,
      valorEst: c.valor,
      margemEst: c.margem,
      chegadaEst,
      distanciaAnteriorM: Math.round(trechos[i].distM),
      duracaoAnteriorS: Math.round(trechos[i].durS),
    };
  });
  return { data, paradas, metricas: metricas(ctx, seq), geometria };
}
