// Otimização conjunta da semana: cada dia selecionado é uma viagem que parte da fábrica.
// Os clientes são distribuídos entre os dias de uma vez só (nunca dia a dia), e cada
// cliente entra em no máximo um dia (exclusividade semanal).
//
// Objetivo: maximizar Σ prêmio(cliente, dia) − Σ custo(viagem), respeitando capacidade e
// jornada. O prêmio vem da estratégia configurada (ver `premio`); o custo é em R$ quando
// há custos cadastrados e em km quando não há.
//
// Algoritmo (heurística determinística, adequada a dezenas de paradas):
// 1. paradas fixas (manuais ou travadas) entram primeiro no seu dia;
// 2. construção por inserção com arrependimento (regret-2) em todos os dias ao mesmo tempo;
// 3. abertura de viagens em dias vazios por agrupamento (clientes que só se pagam juntos);
// 4. busca local: realocação entre dias, remoção de paradas que não se pagam e 2-opt.
import type { MotivoNaoAtribuido } from './types';
import { custoViagem, economiaAtiva, percurso, pesoTotal, viabilidade, type CandidatoRota, type ContextoRota } from './rota';

export const VERSAO_OTIMIZADOR = 'regret2-2opt-v1';

/**
 * Valor de atender um cliente, em "km equivalentes" (quantos km de desvio ele justifica).
 * Calibrado para entregas regionais: um cliente de alta prioridade justifica uma viagem
 * dedicada de até ~300 km (ida e volta). Ajuste aqui se o raio de operação for outro.
 */
export const PREMIO_PRIORIDADE = { alta: 300, intermediaria: 150, baixa: 50 } as const;

const EPS = 1e-6;

export interface ParadaFixa {
  clienteId: string;
  dia: string;
}

export interface EntradaOtimizacao {
  dias: string[];
  /** Paradas que não saem do dia (inclusões manuais e travas), na ordem atual. */
  fixas: ParadaFixa[];
  /** Clientes disponíveis para atribuição automática. */
  livres: string[];
}

export interface NaoAtribuidoOtim {
  clienteId: string;
  motivo: MotivoNaoAtribuido;
  detalhe: string;
}

export interface ResultadoOtimizacao {
  rotas: Record<string, string[]>;
  naoAtribuidos: NaoAtribuidoOtim[];
}

/**
 * Prêmio de atender `c` no `dia`, ponderado pela afinidade com a janela de recompra.
 * - logistica: só a prioridade, com peso reduzido (menos desvios);
 * - equilibrada: média entre prioridade e margem (quando houver margem e custos);
 * - rentabilidade: a margem estimada (benefício incremental = margem − custo adicional).
 */
export function premio(ctx: ContextoRota, c: CandidatoRota, dia: string): number {
  const afinidade = c.afinidade[dia] ?? 1;
  const { custos, estrategia } = ctx.parametros;
  const economica = economiaAtiva(custos);
  // Converte km equivalentes em R$ quando o custo da viagem é medido em R$.
  const custoKm = economica ? Math.max(0.01, custos.porKm ?? (custos.porHora ?? 0) / 60) : 1;
  const porPrioridade = PREMIO_PRIORIDADE[c.prioridade] * custoKm;
  const margem = economica ? c.margem : null;
  let base: number;
  if (estrategia === 'logistica') base = porPrioridade * 0.6;
  else if (estrategia === 'rentabilidade') base = margem ?? porPrioridade * 0.8;
  else base = margem != null ? (porPrioridade + margem) / 2 : porPrioridade;
  // A afinidade desempata entre dias sem derrubar o valor do cliente.
  return base * (0.85 + 0.15 * afinidade);
}

/** Custo da viagem na unidade do objetivo: R$ com custos cadastrados, km sem eles. */
export function custoObjetivo(ctx: ContextoRota, seq: string[]): number {
  if (!seq.length) return 0;
  const r = percurso(ctx, seq);
  const { custos } = ctx.parametros;
  return economiaAtiva(custos) ? custoViagem(custos, r.distM, r.duracaoS, seq.length)! : r.distM / 1000;
}

export interface Insercao {
  seq: string[];
  custo: number;
  viavel: boolean;
  excedeCapacidade: boolean;
  excedeDuracao: boolean;
}

/** Melhor posição para `id` em `seq` (a viável mais barata; se nenhuma for viável, a mais barata). */
export function melhorInsercao(ctx: ContextoRota, seq: string[], id: string): Insercao {
  let melhor: Insercao | null = null;
  for (let pos = 0; pos <= seq.length; pos++) {
    const nova = [...seq.slice(0, pos), id, ...seq.slice(pos)];
    const v = viabilidade(ctx, nova);
    const cand: Insercao = { seq: nova, custo: custoObjetivo(ctx, nova), viavel: !v.excedeCapacidade && !v.excedeDuracao, ...v };
    if (!melhor || (cand.viavel && !melhor.viavel) || (cand.viavel === melhor.viavel && cand.custo < melhor.custo - EPS)) melhor = cand;
  }
  return melhor!;
}

/** 2-opt sobre a sequência (avalia o custo completo: a matriz pode ser assimétrica). */
export function doisOpt(ctx: ContextoRota, seq: string[]): string[] {
  let melhor = seq;
  let custo = custoObjetivo(ctx, seq);
  for (let melhorou = true; melhorou; ) {
    melhorou = false;
    for (let i = 0; i < melhor.length - 1; i++) {
      for (let j = i + 1; j < melhor.length; j++) {
        const cand = [...melhor.slice(0, i), ...melhor.slice(i, j + 1).reverse(), ...melhor.slice(j + 1)];
        const c = custoObjetivo(ctx, cand);
        if (c < custo - EPS) {
          melhor = cand;
          custo = c;
          melhorou = true;
        }
      }
    }
  }
  return melhor;
}

export function otimizar(ctx: ContextoRota, entrada: EntradaOtimizacao): ResultadoOtimizacao {
  const dias = [...new Set(entrada.dias)].sort();
  const rotas: Record<string, string[]> = Object.fromEntries(dias.map((d) => [d, []]));
  const fixas = new Set<string>();
  for (const f of entrada.fixas) {
    if (!rotas[f.dia] || fixas.has(f.clienteId)) continue;
    rotas[f.dia].push(f.clienteId);
    fixas.add(f.clienteId);
  }
  for (const d of dias) rotas[d] = doisOpt(ctx, rotas[d]);

  const livres = [...new Set(entrada.livres)].filter((id) => !fixas.has(id) && ctx.candidatos.has(id)).sort();
  const atribuido = new Map<string, string>();
  const custo = (d: string) => custoObjetivo(ctx, rotas[d]);

  const inserir = () => {
    for (;;) {
      let escolha: { id: string; dia: string; seq: string[]; ganho: number; regret: number } | null = null;
      for (const id of livres) {
        if (atribuido.has(id)) continue;
        const c = ctx.candidatos.get(id)!;
        const opcoes: { dia: string; seq: string[]; ganho: number }[] = [];
        for (const dia of dias) {
          if (c.afinidade[dia] == null) continue;
          const ins = melhorInsercao(ctx, rotas[dia], id);
          if (ins.viavel) opcoes.push({ dia, seq: ins.seq, ganho: premio(ctx, c, dia) - (ins.custo - custo(dia)) });
        }
        opcoes.sort((a, b) => b.ganho - a.ganho || a.dia.localeCompare(b.dia));
        const [melhor, segunda] = opcoes;
        if (!melhor || melhor.ganho <= EPS) continue;
        const regret = melhor.ganho - Math.max(0, segunda?.ganho ?? 0);
        const supera =
          !escolha ||
          regret > escolha.regret + EPS ||
          (Math.abs(regret - escolha.regret) <= EPS && melhor.ganho > escolha.ganho + EPS);
        if (supera) escolha = { id, ...melhor, regret };
      }
      if (!escolha) return;
      rotas[escolha.dia] = doisOpt(ctx, escolha.seq);
      atribuido.set(escolha.id, escolha.dia);
    }
  };

  /**
   * Dia vazio: um cliente sozinho pode não pagar a ida e volta, mas um agrupamento sim.
   * Para cada semente, monta gulosamente o grupo e abre a viagem se o valor total for positivo.
   * Retorna se abriu alguma viagem.
   */
  const abrirRotas = () => {
    let abriu = false;
    for (const dia of dias) {
      if (rotas[dia].length) continue;
      const compativeis = livres.filter((id) => !atribuido.has(id) && ctx.candidatos.get(id)!.afinidade[dia] != null);
      let melhor: { seq: string[]; valor: number } | null = null;
      for (const semente of compativeis) {
        let seq = [semente];
        if (!melhorInsercao(ctx, [], semente).viavel) continue;
        let valor = premio(ctx, ctx.candidatos.get(semente)!, dia) - custoObjetivo(ctx, seq);
        for (;;) {
          let passo: { seq: string[]; ganho: number } | null = null;
          for (const id of compativeis) {
            if (seq.includes(id)) continue;
            const ins = melhorInsercao(ctx, seq, id);
            if (!ins.viavel) continue;
            const ganho = premio(ctx, ctx.candidatos.get(id)!, dia) - (ins.custo - custoObjetivo(ctx, seq));
            if (ganho > EPS && (!passo || ganho > passo.ganho + EPS)) passo = { seq: ins.seq, ganho };
          }
          if (!passo) break;
          seq = passo.seq;
          valor += passo.ganho;
        }
        if (valor > EPS && (!melhor || valor > melhor.valor + EPS)) melhor = { seq, valor };
      }
      if (!melhor) continue;
      rotas[dia] = doisOpt(ctx, melhor.seq);
      for (const id of melhor.seq) atribuido.set(id, dia);
      abriu = true;
    }
    return abriu;
  };

  /** Realoca entre dias ou remove paradas que não se pagam. Retorna se mudou algo. */
  const melhorar = () => {
    let mudou = false;
    for (let iter = 0; iter < 200; iter++) {
      let aplicou = false;
      for (const [id, diaA] of [...atribuido.entries()].sort(([a], [b]) => a.localeCompare(b))) {
        const c = ctx.candidatos.get(id)!;
        const semId = rotas[diaA].filter((x) => x !== id);
        const economia = custo(diaA) - custoObjetivo(ctx, semId);
        let mover: { dia: string; seq: string[]; delta: number } | null = null;
        for (const diaB of dias) {
          if (diaB === diaA || c.afinidade[diaB] == null) continue;
          const ins = melhorInsercao(ctx, rotas[diaB], id);
          if (!ins.viavel) continue;
          const delta = premio(ctx, c, diaB) - premio(ctx, c, diaA) + economia - (ins.custo - custo(diaB));
          if (delta > EPS && (!mover || delta > mover.delta + EPS)) mover = { dia: diaB, seq: ins.seq, delta };
        }
        const deltaRemover = economia - premio(ctx, c, diaA);
        if (mover && mover.delta >= deltaRemover) {
          rotas[diaA] = doisOpt(ctx, semId);
          rotas[mover.dia] = doisOpt(ctx, mover.seq);
          atribuido.set(id, mover.dia);
        } else if (deltaRemover > EPS) {
          rotas[diaA] = doisOpt(ctx, semId);
          atribuido.delete(id);
        } else continue;
        aplicou = mudou = true;
        break;
      }
      if (!aplicou) break;
    }
    return mudou;
  };

  for (let rodada = 0; rodada < 3; rodada++) {
    inserir();
    const abriu = abrirRotas();
    if (abriu) inserir();
    if (!melhorar() && !abriu) break;
  }

  const naoAtribuidos = livres.filter((id) => !atribuido.has(id)).map((id) => motivo(ctx, id, dias, rotas, custo));
  return { rotas, naoAtribuidos };
}

function motivo(
  ctx: ContextoRota,
  id: string,
  dias: string[],
  rotas: Record<string, string[]>,
  custo: (d: string) => number,
): NaoAtribuidoOtim {
  const c = ctx.candidatos.get(id)!;
  const compativeis = dias.filter((d) => c.afinidade[d] != null);
  if (!compativeis.length) {
    return { clienteId: id, motivo: 'fora_da_janela', detalhe: 'A janela de recompra estimada não coincide com os dias selecionados.' };
  }
  const tentativas = compativeis.map((dia) => ({ dia, ins: melhorInsercao(ctx, rotas[dia], id) }));
  const viaveis = tentativas.filter((t) => t.ins.viavel);
  if (!viaveis.length) {
    if (tentativas.every((t) => t.ins.excedeCapacidade)) {
      const kg = pesoTotal(ctx, [id]).kg;
      return { clienteId: id, motivo: 'capacidade', detalhe: `Sem capacidade de carga nos dias compatíveis (pedido estimado de ${kg} kg).` };
    }
    const sozinho = percurso(ctx, [id]).duracaoS / 3600;
    const maxH = (ctx.parametros.duracaoMaxMin ?? 0) / 60;
    return {
      clienteId: id,
      motivo: 'duracao_maxima',
      detalhe:
        sozinho > maxH
          ? `Só a ida e volta levaria cerca de ${Math.round(sozinho)}h, acima da jornada máxima de ${Math.round(maxH)}h.`
          : 'A inclusão ultrapassaria a jornada máxima da viagem nos dias compatíveis.',
    };
  }
  const melhor = viaveis
    .map((t) => ({ ...t, extra: percurso(ctx, t.ins.seq).distM - percurso(ctx, rotas[t.dia]).distM, custoExtra: t.ins.custo - custo(t.dia) }))
    .sort((a, b) => a.custoExtra - b.custoExtra)[0];
  const km = Math.round(melhor.extra / 1000);
  const emReais = economiaAtiva(ctx.parametros.custos);
  return {
    clienteId: id,
    motivo: 'desvio_alto',
    detalhe: emReais
      ? `Incluir exigiria +${km} km (custo adicional de R$ ${melhor.custoExtra.toFixed(2)}), acima do benefício estimado.`
      : `Incluir exigiria +${km} km de desvio, acima do que a prioridade do cliente justifica.`,
  };
}
