// Previsão de recompra (funções puras). O modelo é trocável: implemente `ModeloRecompra`
// e passe-o ao planejamento (planejarSemana({ modelo })) sem mudar o otimizador nem a interface.
//
// Limitações conscientes do modelo v1 ("intervalo"):
// - Estima o RITMO DE COMPRA, não o consumo nem o estoque do cliente.
// - A quantidade comprada não é tratada como consumo: ela só alarga a janela quando a
//   última compra foi muito maior ou menor que o habitual.
// - Sem pelo menos duas compras não há previsão (confiança "insuficiente").
import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';
import type { Cliente, ConfiancaPrevisao, Pedido, PrevisaoRecompra, PrioridadeCandidato, Produto } from './types';

/** Venda que conta para o histórico: pedido ou faturado, tipo venda. */
export const isVenda = (p: Pedido) => p.tipo === 'venda' && (p.status === 'pedido' || p.status === 'faturado');

export type Previsao = Omit<PrevisaoRecompra, 'prioridade' | 'diasCompativeis'>;

export interface EntradaPrevisao {
  cliente: Cliente;
  /** Pedidos do cliente (qualquer status: só as vendas são consideradas). */
  pedidos: Pedido[];
  produtos: Map<string, Produto>;
  referencia: Date;
}

export interface ModeloRecompra {
  readonly versao: string;
  prever(entrada: EntradaPrevisao): Previsao;
}

/** Compras mais recentes usadas para o ritmo e para o volume. */
const HISTORICO_RITMO = 12;
const HISTORICO_VOLUME = 6;

export const diaIso = (d: Date) => format(d, 'yyyy-MM-dd');
const br = (d: Date) => format(d, 'dd/MM/yyyy');
const round2 = (n: number) => Math.round(n * 100) / 100;

export function mediana(valores: number[]): number {
  const v = [...valores].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

interface Compra {
  data: Date;
  peso: number | null;
  valor: number;
  margem: number | null;
}

/** Agrupa as vendas por dia (dois pedidos no mesmo dia = uma compra). */
function compras(entrada: EntradaPrevisao): Compra[] {
  const porDia = new Map<string, Pedido[]>();
  for (const p of entrada.pedidos) {
    if (p.clienteId !== entrada.cliente.id || !isVenda(p)) continue;
    const data = parseISO(p.emissao);
    if (data > entrada.referencia) continue;
    const chave = diaIso(data);
    porDia.set(chave, [...(porDia.get(chave) ?? []), p]);
  }
  return [...porDia.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([chave, pedidos]) => {
      const itens = pedidos.flatMap((p) => p.itens);
      const produtos = itens.map((i) => entrada.produtos.get(i.produtoId));
      const pesoConhecido = produtos.every((p) => p?.pesoKg != null);
      const custoConhecido = produtos.every((p) => p?.custoUnitario != null);
      return {
        data: parseISO(chave),
        peso: pesoConhecido ? round2(itens.reduce((s, i, k) => s + i.quantidade * produtos[k]!.pesoKg!, 0)) : null,
        valor: round2(itens.reduce((s, i) => s + i.subtotal, 0)),
        margem: custoConhecido ? round2(itens.reduce((s, i, k) => s + i.subtotal - i.quantidade * produtos[k]!.custoUnitario!, 0)) : null,
      };
    });
}

/** Mediana dos valores conhecidos; informa quantos ficaram de fora. */
function estimar(valores: (number | null)[]) {
  const conhecidos = valores.filter((v): v is number => v != null);
  return { valor: conhecidos.length ? round2(mediana(conhecidos)) : null, faltando: valores.length - conhecidos.length };
}

export class ModeloIntervalo implements ModeloRecompra {
  readonly versao = 'intervalo-v1';

  prever(entrada: EntradaPrevisao): Previsao {
    const { cliente, referencia } = entrada;
    const historico = compras(entrada).slice(-HISTORICO_RITMO);
    const ultima = historico.at(-1);
    const recentes = historico.slice(-HISTORICO_VOLUME);
    const peso = estimar(recentes.map((c) => c.peso));
    const margem = estimar(recentes.map((c) => c.margem));
    const alertas: string[] = [];
    if (!cliente.localizacao) alertas.push('Cliente sem localização no mapa: não entra na rota automaticamente.');
    if (recentes.length && peso.faltando) {
      alertas.push(
        peso.valor == null
          ? 'Produtos comprados sem peso cadastrado: peso do pedido desconhecido.'
          : `Peso estimado com ${recentes.length - peso.faltando} de ${recentes.length} pedidos (há produtos sem peso cadastrado).`,
      );
    }
    if (recentes.length && margem.valor == null) alertas.push('Produtos sem custo cadastrado: margem não estimada.');

    const base: Previsao = {
      clienteId: cliente.id,
      clienteNome: cliente.nomeFantasia || cliente.razaoSocial,
      cidade: cliente.endereco.cidade,
      uf: cliente.endereco.uf,
      localizacao: cliente.localizacao ? { lat: cliente.localizacao.lat, lng: cliente.localizacao.lng } : null,
      ultimaCompraEm: ultima ? diaIso(ultima.data) : null,
      comprasConsideradas: historico.length,
      intervaloMedianoDias: null,
      dataProvavel: null,
      janela: null,
      pesoEstKg: peso.valor,
      valorEst: estimar(recentes.map((c) => c.valor)).valor,
      margemEst: margem.valor,
      confianca: 'insuficiente',
      fatores: [],
      alertas,
    };

    if (!ultima) return { ...base, fatores: ['Nenhuma compra registrada: não há base para estimar a recompra.'] };
    if (historico.length === 1) {
      return { ...base, fatores: [`Apenas uma compra registrada (${br(ultima.data)}): ainda não há ritmo de compra.`] };
    }

    const intervalos = historico.slice(1).map((c, i) => differenceInCalendarDays(c.data, historico[i].data));
    const m = Math.round(mediana(intervalos));
    const media = intervalos.reduce((s, v) => s + v, 0) / intervalos.length;
    const desvio = Math.sqrt(intervalos.reduce((s, v) => s + (v - media) ** 2, 0) / intervalos.length);
    const cv = media > 0 ? desvio / media : 0;
    const mad = mediana(intervalos.map((v) => Math.abs(v - m)));
    const diasDesde = differenceInCalendarDays(referencia, ultima.data);

    let confianca: ConfiancaPrevisao = intervalos.length >= 4 && cv <= 0.35 ? 'alta' : intervalos.length >= 2 && cv <= 0.6 ? 'media' : 'baixa';
    const fatores = [
      `Compra a cada ${m} dias, em mediana (${intervalos.length} ${intervalos.length === 1 ? 'intervalo' : 'intervalos'} entre compras).`,
      `Última compra em ${br(ultima.data)} (${diasDesde} dias atrás).`,
    ];
    if (intervalos.length < 2) fatores.push('Poucas compras: a estimativa é frágil.');
    if (cv > 0.35) fatores.push(`Intervalos irregulares (variação de ${Math.round(cv * 100)}%).`);
    if (diasDesde > Math.max(3 * m, 60)) {
      confianca = 'baixa';
      alertas.push(`Sem compras há ${diasDesde} dias, bem acima do ritmo habitual: o cliente pode ter deixado de comprar.`);
    }

    // A janela cresce com a irregularidade e, se a última compra fugiu do volume habitual,
    // para o lado em que a recompra tende a ir (sem supor consumo).
    const spread = Math.min(Math.max(2, Math.round(1.4826 * mad)), Math.max(2, Math.round(m / 2)));
    let [extraAntes, extraDepois] = [0, 0];
    const pesoHabitual = estimar(historico.slice(0, -1).map((c) => c.peso)).valor;
    if (ultima.peso != null && pesoHabitual) {
      const razao = ultima.peso / pesoHabitual;
      if (razao >= 1.5) {
        extraDepois = Math.round(m * 0.25);
        fatores.push(`A última compra foi ${Math.round((razao - 1) * 100)}% maior que o habitual: a recompra pode demorar mais.`);
      } else if (razao <= 0.67) {
        extraAntes = Math.round(m * 0.25);
        fatores.push(`A última compra foi ${Math.round((1 - razao) * 100)}% menor que o habitual: a recompra pode antecipar.`);
      }
    }
    const provavel = addDays(ultima.data, m);
    const janela = { inicio: diaIso(addDays(provavel, -spread - extraAntes)), fim: diaIso(addDays(provavel, spread + extraDepois)) };
    fatores.push(`Recompra provável por volta de ${br(provavel)} (janela ${br(parseISO(janela.inicio))} a ${br(parseISO(janela.fim))}).`);

    return { ...base, intervaloMedianoDias: m, dataProvavel: diaIso(provavel), janela, confianca, fatores, alertas };
  }
}

export interface Classificacao {
  prioridade: PrioridadeCandidato;
  diasCompativeis: string[];
  /** 0–1 por dia compatível: quanto o dia combina com a janela de recompra. */
  afinidade: Record<string, number>;
}

/** Afinidade do dia com a previsão; null = incompatível. */
export function afinidadeDia(p: Previsao, dia: string, toleranciaDias: number): number | null {
  if (!p.dataProvavel || !p.janela || p.intervaloMedianoDias == null) return null;
  const d = parseISO(dia);
  const dist = Math.abs(differenceInCalendarDays(d, parseISO(p.dataProvavel)));
  const ini = addDays(parseISO(p.janela.inicio), -toleranciaDias);
  const fim = addDays(parseISO(p.janela.fim), toleranciaDias);
  if (d >= parseISO(p.janela.inicio) && d <= parseISO(p.janela.fim)) return Math.max(0.6, 1 - 0.02 * dist);
  if (d >= ini && d <= fim) return Math.max(0.6, 0.85 - 0.02 * dist);
  // Recompra prevista já passou sem pedido registrado: ainda vale o contato por até um ciclo.
  if (d > fim && dist <= p.intervaloMedianoDias) return AFINIDADE_ATRASO;
  return null;
}

const AFINIDADE_ATRASO = 0.5;

export function classificar(p: Previsao, dias: string[], toleranciaDias: number): Classificacao {
  const afinidade: Record<string, number> = {};
  for (const dia of dias) {
    const a = afinidadeDia(p, dia, toleranciaDias);
    if (a != null) afinidade[dia] = Math.round(a * 100) / 100;
  }
  const diasCompativeis = Object.keys(afinidade).sort();
  const confiavel = p.confianca === 'alta' || p.confianca === 'media';
  // Só atraso (sem dia dentro da janela ± tolerância): necessidade plausível, mas incerta.
  const naJanela = Object.values(afinidade).some((a) => a > AFINIDADE_ATRASO);
  let prioridade: PrioridadeCandidato = 'baixa';
  if (p.confianca !== 'insuficiente' && p.dataProvavel) {
    if (diasCompativeis.length) prioridade = confiavel && naJanela ? 'alta' : 'intermediaria';
    else {
      // Fora da janela, mas perto: vale o contato comercial antecipado.
      const ultimo = [...dias].sort().at(-1);
      const proximo = ultimo != null && Math.abs(differenceInCalendarDays(parseISO(p.dataProvavel), parseISO(ultimo))) <= 7 + toleranciaDias;
      if (proximo && confiavel) prioridade = 'intermediaria';
    }
  }
  return { prioridade, diasCompativeis, afinidade };
}
