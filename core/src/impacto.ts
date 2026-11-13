// Impacto incremental de incluir um cliente numa viagem (cenário A × cenário B).
// O resultado orienta o usuário: nenhum cliente é rejeitado automaticamente.
import type { ImpactoInclusao, MetricasRota } from './types';
import { doisOpt, melhorInsercao } from './otimizador';
import { economiaAtiva, metricas, type ContextoRota } from './rota';

const round2 = (n: number) => Math.round(n * 100) / 100;
const km = (m: number) => `${(m / 1000).toFixed(1).replace('.', ',')} km`;
const min = (s: number) => `${Math.round(s / 60)} min`;
const reais = (v: number) => `R$ ${Math.abs(v).toFixed(2).replace('.', ',')}`;
const diff = (a: number | null, b: number | null) => (a != null && b != null ? round2(b - a) : null);

export interface EntradaImpacto {
  clienteId: string;
  dia: string;
  /** Paradas atuais do dia (sem o cliente). */
  seqAtual: string[];
  jaAtribuidoEm: string | null;
}

export function avaliarInclusao(ctx: ContextoRota, e: EntradaImpacto): ImpactoInclusao {
  const c = ctx.candidatos.get(e.clienteId)!;
  const seqA = e.seqAtual.filter((id) => id !== e.clienteId);
  const seqB = doisOpt(ctx, melhorInsercao(ctx, seqA, e.clienteId).seq);
  const [mA, mB] = [metricas(ctx, seqA), metricas(ctx, seqB)];
  const cenario = (seq: string[], m: MetricasRota) => ({
    paradas: seq.map((id) => ({ clienteId: id, clienteNome: ctx.candidatos.get(id)!.clienteNome })),
    metricas: m,
  });

  const deltaCusto = diff(mA.custo, mB.custo);
  const delta = {
    distanciaM: mB.distanciaM - mA.distanciaM,
    duracaoS: mB.duracaoS - mA.duracaoS,
    pesoKg: round2(mB.pesoKg - mA.pesoKg),
    custo: deltaCusto,
    margem: c.margem,
    // Benefício incremental = margem de contribuição adicional − custos adicionais da viagem.
    resultado: c.margem != null && deltaCusto != null ? round2(c.margem - deltaCusto) : null,
  };

  const explicacao = [`A rota passa de ${mA.paradas} para ${mB.paradas} paradas: +${km(delta.distanciaM)} e +${min(delta.duracaoS)}.`];
  if (c.pesoKg != null) explicacao.push(`Carga estimada do cliente: ${c.pesoKg} kg.`);
  else explicacao.push('Peso do pedido desconhecido: a carga total fica subestimada.');
  if (e.jaAtribuidoEm) explicacao.push(`O cliente já está planejado para ${e.jaAtribuidoEm}; incluí-lo aqui o retira daquele dia.`);

  const economica = economiaAtiva(ctx.parametros.custos) && delta.resultado != null;
  let veredito: ImpactoInclusao['veredito'];

  if ((mB.excedeCapacidade && !mA.excedeCapacidade) || (mB.excedeDuracao && !mA.excedeDuracao)) {
    veredito = 'piora';
    if (mB.excedeCapacidade) explicacao.push('A carga ultrapassa a capacidade do veículo.');
    if (mB.excedeDuracao) explicacao.push('A viagem ultrapassa a jornada máxima configurada.');
  } else if (economica) {
    const r = delta.resultado!;
    const limiar = Math.max(5, Math.abs(mB.custo ?? 0) * 0.02);
    veredito = r > limiar ? 'melhora' : r < -limiar ? 'piora' : 'neutro_inconclusivo';
    explicacao.push(
      `Margem estimada de ${reais(c.margem!)} contra custo adicional de ${reais(deltaCusto!)}: ` +
        `${r >= 0 ? 'benefício' : 'prejuízo'} incremental de ${reais(r)}.`,
    );
  } else {
    explicacao.push(
      economiaAtiva(ctx.parametros.custos)
        ? 'Sem custo dos produtos para estimar a margem: avaliação apenas logística.'
        : 'Custos da viagem não configurados: avaliação apenas logística.',
    );
    if (!seqA.length) {
      veredito = 'neutro_inconclusivo';
      explicacao.push('O dia não tem outras paradas: seria uma viagem dedicada a este cliente.');
    } else {
      // Eficiência: o desvio comparado à distância média por parada da rota atual.
      const porParada = mA.distanciaM / mA.paradas;
      veredito = delta.distanciaM <= porParada * 0.75 ? 'melhora' : delta.distanciaM > porParada * 1.5 ? 'piora' : 'neutro_inconclusivo';
      explicacao.push(`A rota atual percorre em média ${km(porParada)} por parada; o desvio para este cliente é de ${km(delta.distanciaM)}.`);
    }
  }

  return {
    clienteId: c.clienteId,
    clienteNome: c.clienteNome,
    dia: e.dia,
    jaAtribuidoEm: e.jaAtribuidoEm,
    cenarioA: cenario(seqA, mA),
    cenarioB: cenario(seqB, mB),
    delta,
    veredito,
    base: economica ? 'economica' : 'logistica',
    explicacao,
  };
}
