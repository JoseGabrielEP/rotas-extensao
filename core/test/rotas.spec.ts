import { addDays, format } from 'date-fns';
import { matrizEstimada } from '../src/geo';
import { avaliarInclusao } from '../src/impacto';
import { otimizar } from '../src/otimizador';
import { classificar, ModeloIntervalo } from '../src/previsao';
import { metricas, type CandidatoRota, type ContextoRota, type ParametrosRota } from '../src/rota';
import type { GeoPonto, Pedido } from '../src/types';
import { cliente, pedido, produto } from './fixtures';

const REF = new Date(2026, 10, 2, 12); // segunda, 02/11/2026
const dia = (d: Date) => format(d, 'yyyy-MM-dd');
const emissao = (diasAntes: number) => addDays(REF, -diasAntes).toISOString();

describe('previsão de recompra (modelo intervalo)', () => {
  const modelo = new ModeloIntervalo();
  const racao = produto({ id: 'racao', pesoKg: 25, custoUnitario: 60, precoTabela: 100 });
  const semPeso = produto({ id: 'sem-peso', pesoKg: null });
  const produtos = new Map([racao, semPeso].map((p) => [p.id, p]));
  const compra = (clienteId: string, diasAntes: number, quantidade = 10, produtoId = 'racao'): Pedido =>
    pedido({
      clienteId,
      emissao: emissao(diasAntes),
      itens: [{ produtoId, quantidade, precoUnitario: 100, subtotal: 100 * quantidade }],
    });

  it('cliente regular: ritmo de 14 dias com confiança alta, peso, receita e margem estimados', () => {
    const c = cliente({ id: 'reg' });
    const pedidos = [70, 56, 42, 28, 14, 4].map((d) => compra('reg', d));
    const p = modelo.prever({ cliente: c, pedidos, produtos, referencia: REF });
    expect(p.confianca).toBe('alta');
    expect(p.intervaloMedianoDias).toBe(14);
    expect(p.dataProvavel).toBe(dia(addDays(REF, 10)));
    expect(p.pesoEstKg).toBe(250);
    expect(p.valorEst).toBe(1000);
    expect(p.margemEst).toBe(400);
    expect(p.janela!.inicio <= p.dataProvavel! && p.dataProvavel! <= p.janela!.fim).toBe(true);
    expect(p.fatores.join(' ')).toMatch(/a cada 14 dias/);
  });

  it('cliente irregular recebe confiança baixa e a justificativa', () => {
    const pedidos = [130, 125, 85, 73, 13].map((d) => compra('irr', d));
    const p = modelo.prever({ cliente: cliente({ id: 'irr' }), pedidos, produtos, referencia: REF });
    expect(p.confianca).toBe('baixa');
    expect(p.fatores.join(' ')).toMatch(/irregulares/);
  });

  it('com uma compra só não há previsão (sem data inventada)', () => {
    const p = modelo.prever({ cliente: cliente({ id: 'um' }), pedidos: [compra('um', 10)], produtos, referencia: REF });
    expect(p.confianca).toBe('insuficiente');
    expect(p.dataProvavel).toBeNull();
    expect(classificar(p, [dia(REF)], 3).prioridade).toBe('baixa');
  });

  it('ignora orçamentos, cancelados e bonificações', () => {
    const pedidos = [compra('x', 30), { ...compra('x', 20), status: 'cancelado' as const }, { ...compra('x', 10), tipo: 'bonificacao' as const }, { ...compra('x', 5), status: 'orcamento' as const }];
    expect(modelo.prever({ cliente: cliente({ id: 'x' }), pedidos, produtos, referencia: REF }).comprasConsideradas).toBe(1);
  });

  it('produto sem peso: não inventa peso nem margem e avisa', () => {
    const pedidos = [42, 28, 14].map((d) => compra('sp', d, 5, 'sem-peso'));
    const p = modelo.prever({ cliente: cliente({ id: 'sp' }), pedidos, produtos, referencia: REF });
    expect(p.pesoEstKg).toBeNull();
    expect(p.margemEst).toBeNull();
    expect(p.alertas.join(' ')).toMatch(/sem peso/);
  });

  it('sem compras há muito tempo: confiança baixa com alerta de possível perda', () => {
    const pedidos = [400, 386, 372, 358, 344].map((d) => compra('perdido', d));
    const p = modelo.prever({ cliente: cliente({ id: 'perdido' }), pedidos, produtos, referencia: REF });
    expect(p.confianca).toBe('baixa');
    expect(p.alertas.join(' ')).toMatch(/deixado de comprar/);
  });

  it('classifica pela janela de recompra e lista os dias compatíveis', () => {
    const pedidos = [70, 56, 42, 28, 14, 4].map((d) => compra('reg', d));
    const p = modelo.prever({ cliente: cliente({ id: 'reg' }), pedidos, produtos, referencia: REF });
    const perto = classificar(p, [dia(addDays(REF, 9)), dia(addDays(REF, 10))], 2);
    expect(perto.prioridade).toBe('alta');
    expect(perto.diasCompativeis).toHaveLength(2);
    expect(perto.afinidade[dia(addDays(REF, 10))]).toBe(1);
    expect(classificar(p, [dia(addDays(REF, 40))], 2).prioridade).toBe('baixa');
  });
});

/* -------------------------------------------------------------------------- */

const FABRICA: GeoPonto = { lat: -29.68, lng: -53.81 };
const TER = '2026-11-10';
const QUA = '2026-11-11';
const QUI = '2026-11-12';

interface Ponto extends GeoPonto {
  peso?: number | null;
  margem?: number | null;
  prioridade?: CandidatoRota['prioridade'];
  dias?: string[];
}

function contexto(pontos: Record<string, Ponto>, parametros: Partial<ParametrosRota> = {}, dias = [TER, QUA]): ContextoRota {
  const ids = Object.keys(pontos);
  const candidatos = new Map<string, CandidatoRota>(
    ids.map((id, i) => {
      const p = pontos[id];
      const permitidos = p.dias ?? dias;
      return [
        id,
        {
          clienteId: id,
          clienteNome: id,
          ponto: i + 1,
          pesoKg: p.peso === undefined ? 1000 : p.peso,
          valor: null,
          margem: p.margem ?? null,
          prioridade: p.prioridade ?? 'alta',
          afinidade: Object.fromEntries(permitidos.map((d) => [d, 1])),
        },
      ];
    }),
  );
  return {
    matriz: matrizEstimada([FABRICA, ...ids.map((id) => pontos[id])], 60),
    candidatos,
    parametros: {
      destinoFinal: 'fabrica',
      capacidadeKg: null,
      duracaoMaxMin: null,
      tempoParadaMin: 20,
      horaSaida: '07:00',
      custos: { porKm: null, porHora: null, fixoViagem: null },
      estrategia: 'equilibrada',
      ...parametros,
    },
  };
}

// Dois agrupamentos: leste (~50 km) e oeste (~130 km) da fábrica.
const LESTE = { A: { lat: -29.6, lng: -53.3 }, B: { lat: -29.65, lng: -53.28 }, C: { lat: -29.7, lng: -53.32 } };
const OESTE = { D: { lat: -29.75, lng: -55.15 }, E: { lat: -29.8, lng: -55.1 }, F: { lat: -29.7, lng: -55.2 } };

describe('otimizador semanal', () => {
  it('com capacidade limitada, agrupa clientes próximos no mesmo dia (sem repetir clientes)', () => {
    const ctx = contexto({ ...LESTE, ...OESTE }, { capacidadeKg: 3500 });
    const r = otimizar(ctx, { dias: [TER, QUA], fixas: [], livres: Object.keys({ ...LESTE, ...OESTE }) });
    const grupos = Object.values(r.rotas).map((s) => [...s].sort().join(''));
    expect(grupos.sort()).toEqual(['ABC', 'DEF']);
    const todos = Object.values(r.rotas).flat();
    expect(new Set(todos).size).toBe(todos.length);
    expect(r.naoAtribuidos).toEqual([]);
  });

  it('só cria rotas para os dias selecionados', () => {
    const ctx = contexto(LESTE, {}, [TER, QUA, QUI]);
    const r = otimizar(ctx, { dias: [QUA], fixas: [], livres: Object.keys(LESTE) });
    expect(Object.keys(r.rotas)).toEqual([QUA]);
  });

  it('respeita a janela de recompra de cada cliente', () => {
    const ctx = contexto({ A: { ...LESTE.A, dias: [QUA] }, B: { ...LESTE.B, dias: [] } });
    const r = otimizar(ctx, { dias: [TER, QUA], fixas: [], livres: ['A', 'B'] });
    expect(r.rotas[QUA]).toEqual(['A']);
    expect(r.naoAtribuidos).toEqual([expect.objectContaining({ clienteId: 'B', motivo: 'fora_da_janela' })]);
  });

  it('não ultrapassa a capacidade e explica o motivo', () => {
    const ctx = contexto({ A: { ...LESTE.A, peso: 3000 }, B: { ...LESTE.B, peso: 9000 } }, { capacidadeKg: 4000 });
    const r = otimizar(ctx, { dias: [TER], fixas: [], livres: ['A', 'B'] });
    expect(r.rotas[TER]).toEqual(['A']);
    expect(r.naoAtribuidos[0]).toMatchObject({ clienteId: 'B', motivo: 'capacidade' });
    expect(metricas(ctx, r.rotas[TER]).excedeCapacidade).toBe(false);
  });

  it('respeita a jornada máxima', () => {
    const ctx = contexto({ ...LESTE, ...OESTE }, { duracaoMaxMin: 4 * 60 });
    const r = otimizar(ctx, { dias: [TER], fixas: [], livres: Object.keys({ ...LESTE, ...OESTE }) });
    expect(metricas(ctx, r.rotas[TER]).excedeDuracao).toBe(false);
    expect(r.naoAtribuidos.length).toBeGreaterThan(0);
  });

  it('não inclui cliente distante de baixa prioridade (desvio não compensa)', () => {
    const ctx = contexto({ A: LESTE.A, LONGE: { lat: -22.9, lng: -43.2, prioridade: 'baixa' } });
    const r = otimizar(ctx, { dias: [TER], fixas: [], livres: ['A', 'LONGE'] });
    expect(r.rotas[TER]).toEqual(['A']);
    expect(r.naoAtribuidos[0]).toMatchObject({ clienteId: 'LONGE', motivo: 'desvio_alto' });
  });

  it('mantém paradas fixas no dia escolhido pelo usuário', () => {
    const ctx = contexto({ ...LESTE, ...OESTE }, { capacidadeKg: 3500 });
    const r = otimizar(ctx, { dias: [TER, QUA], fixas: [{ clienteId: 'D', dia: TER }, { clienteId: 'A', dia: QUA }], livres: ['B', 'C', 'E', 'F'] });
    expect(r.rotas[TER]).toContain('D');
    expect(r.rotas[QUA]).toContain('A');
  });

  it('é determinístico', () => {
    const ctx = contexto({ ...LESTE, ...OESTE }, { capacidadeKg: 3500 });
    const entrada = { dias: [TER, QUA], fixas: [], livres: ['F', 'A', 'E', 'B', 'D', 'C'] };
    expect(otimizar(ctx, entrada)).toEqual(otimizar(ctx, { ...entrada, livres: [...entrada.livres].reverse() }));
  });

  it('o destino final muda a distância (retorno à fábrica × encerrar no último cliente)', () => {
    const volta = metricas(contexto(LESTE), ['A', 'B', 'C']);
    const semVolta = metricas(contexto(LESTE, { destinoFinal: 'ultimo_cliente' }), ['A', 'B', 'C']);
    expect(volta.distanciaM).toBeGreaterThan(semVolta.distanciaM + 40_000);
  });
});

describe('impacto incremental da inclusão', () => {
  const custos = { porKm: 2.5, porHora: null, fixoViagem: null };

  it('cliente próximo e com boa margem melhora a viabilidade', () => {
    const ctx = contexto({ ...LESTE, NOVO: { lat: -29.62, lng: -53.31, margem: 800 } }, { custos });
    const i = avaliarInclusao(ctx, { clienteId: 'NOVO', dia: TER, seqAtual: ['A', 'B', 'C'], jaAtribuidoEm: null });
    expect(i.base).toBe('economica');
    expect(i.veredito).toBe('melhora');
    expect(i.delta.resultado).toBeGreaterThan(0);
    expect(i.cenarioB.metricas.paradas).toBe(4);
  });

  it('venda positiva com desvio grande reduz a viabilidade', () => {
    const ctx = contexto({ ...LESTE, LONGE: { ...OESTE.D, margem: 150 } }, { custos });
    const i = avaliarInclusao(ctx, { clienteId: 'LONGE', dia: TER, seqAtual: ['A', 'B', 'C'], jaAtribuidoEm: null });
    expect(i.delta.margem).toBe(150);
    expect(i.delta.resultado).toBeLessThan(0);
    expect(i.veredito).toBe('piora');
  });

  it('sem custos cadastrados: só avaliação logística, sem números econômicos inventados', () => {
    const ctx = contexto({ ...LESTE, NOVO: { lat: -29.62, lng: -53.31 } });
    const i = avaliarInclusao(ctx, { clienteId: 'NOVO', dia: TER, seqAtual: ['A', 'B', 'C'], jaAtribuidoEm: null });
    expect(i.base).toBe('logistica');
    expect(i.delta.custo).toBeNull();
    expect(i.delta.resultado).toBeNull();
    expect(i.veredito).toBe('melhora');
  });

  it('com custos mas sem margem do cliente, o resultado é inconclusivo economicamente', () => {
    const ctx = contexto({ ...LESTE, NOVO: { ...OESTE.D, margem: null } }, { custos });
    const i = avaliarInclusao(ctx, { clienteId: 'NOVO', dia: TER, seqAtual: ['A', 'B', 'C'], jaAtribuidoEm: null });
    expect(i.base).toBe('logistica');
    expect(i.delta.custo).toBeGreaterThan(0);
    expect(i.delta.resultado).toBeNull();
  });

  it('ultrapassar a capacidade é sinalizado como piora, sem rejeitar o cliente', () => {
    const ctx = contexto({ ...LESTE, NOVO: { lat: -29.62, lng: -53.31, peso: 2000 } }, { capacidadeKg: 4000 });
    const i = avaliarInclusao(ctx, { clienteId: 'NOVO', dia: TER, seqAtual: ['A', 'B', 'C'], jaAtribuidoEm: QUA });
    expect(i.veredito).toBe('piora');
    expect(i.explicacao.join(' ')).toMatch(/capacidade/);
    expect(i.explicacao.join(' ')).toMatch(QUA);
  });
});
