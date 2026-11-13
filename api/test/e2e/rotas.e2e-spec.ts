import { addDays, addWeeks, format, startOfWeek } from 'date-fns';
import type { Cliente, Paginated, PlanoRota } from '@rotas-extensao/core';
import { createTestApp, type TestApp } from '../support/app';

let t: TestApp;
beforeAll(async () => (t = await createTestApp()));
afterAll(() => t.close());

const segunda = startOfWeek(addWeeks(new Date(), 1), { weekStartsOn: 1 });
const dia = (n: number) => format(addDays(segunda, n), 'yyyy-MM-dd');
const [TER, QUA, QUI] = [dia(1), dia(2), dia(3)];

const paradas = (p: PlanoRota) => p.dias.flatMap((d) => d.paradas.map((x) => x.clienteId));
const diaDoCliente = (p: PlanoRota, id: string) => p.dias.find((d) => d.paradas.some((x) => x.clienteId === id))?.data ?? null;

describe('configuração de logística', () => {
  it('devolve a configuração da demo e o serviço de mapas em uso', async () => {
    const r = await t.api.get('/logistica/config').expect(200);
    expect(r.body.fabrica).toMatchObject({ lat: expect.any(Number), lng: expect.any(Number) });
    expect(r.body.servicoMapas).toBe('estimativa');
  });

  it('altera parcialmente sem perder o restante', async () => {
    const r = await t.api.put('/logistica/config', { custos: { fixoViagem: 150 } }).expect(200);
    expect(r.body.custos).toEqual({ porKm: 3.2, porHora: 45, fixoViagem: 150 });
    await t.api.put('/logistica/config', { custos: { fixoViagem: null } }).expect(200);
  });

  it('valida a hora de saída', async () => {
    await t.api.put('/logistica/config', { veiculo: { horaSaida: '25:00' } }).expect(400);
  });

  it('busca de endereço sem serviço de mapas responde 503 (o pino manual continua disponível)', async () => {
    const r = await t.api.post('/logistica/geocodificar', { texto: 'Rua do Acampamento, Santa Maria' }).expect(503);
    expect(r.body.message).toMatch(/pino/);
  });

  it('informa o consumo do serviço de mapas', async () => {
    await t.api.get('/logistica/uso').expect(200);
  });
});

describe('candidatos (previsão de recompra)', () => {
  it('lista previsões classificadas, com justificativa', async () => {
    const r = await t.api.get(`/rotas/candidatos?dias=${TER},${QUA}`).expect(200);
    expect(r.body.length).toBeGreaterThan(0);
    const c = r.body[0];
    expect(c).toMatchObject({ prioridade: expect.any(String), confianca: expect.any(String), fatores: expect.any(Array) });
    expect(r.body.filter((x: { prioridade: string }) => x.prioridade === 'alta').length).toBeGreaterThan(0);
  });

  it('exige os dias', async () => {
    await t.api.get('/rotas/candidatos').expect(400);
  });
});

describe('planejamento semanal', () => {
  let plano: PlanoRota;
  let extra: Cliente;

  it('recusa dias de semanas diferentes', async () => {
    await t.api.post('/rotas/planos', { dias: [TER, dia(8)] }).expect(400);
  });

  it('cria o planejamento sem repetir clientes entre os dias', async () => {
    const r = await t.api.post('/rotas/planos', { dias: [QUI, TER, QUA] }).expect(201);
    plano = r.body;
    expect(plano.diasSelecionados).toEqual([TER, QUA, QUI]);
    expect(plano.dias.map((d) => d.data)).toEqual([TER, QUA, QUI]);
    const ids = paradas(plano);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
    expect(plano.fonteDistancias).toBe('estimativa');
    expect(plano.alertas.join(' ')).toMatch(/linha reta/);
    expect(plano.original.dias).toEqual(plano.dias);
    expect(plano).not.toHaveProperty('matriz');
    expect(plano.naoAtribuidos.every((n) => !ids.includes(n.clienteId))).toBe(true);
  });

  it('simula a inclusão de um cliente fora da sugestão (cenários A e B)', async () => {
    const clientes = (await t.api.get('/clientes?pageSize=500').expect(200)).body as Paginated<Cliente>;
    extra = clientes.items.find((c) => c.localizacao && !paradas(plano).includes(c.id))!;
    expect(extra).toBeDefined();
    const r = await t.api.post(`/rotas/planos/${plano.id}/simular`, { clienteId: extra.id, dia: TER }).expect(200);
    expect(r.body.cenarioB.metricas.paradas).toBe(r.body.cenarioA.metricas.paradas + 1);
    expect(['melhora', 'neutro_inconclusivo', 'piora']).toContain(r.body.veredito);
    expect(r.body.jaAtribuidoEm).toBeNull();
    // Simular não altera o plano.
    const depois = (await t.api.get(`/rotas/planos/${plano.id}`).expect(200)).body as PlanoRota;
    expect(paradas(depois)).toEqual(paradas(plano));
  });

  it('inclui manualmente (parada fixada) e aplica a exclusividade semanal', async () => {
    let r = await t.api.post(`/rotas/planos/${plano.id}/paradas`, { clienteId: extra.id, dia: TER }).expect(200);
    const parada = r.body.dias.find((d: { data: string }) => d.data === TER).paradas.find((p: { clienteId: string }) => p.clienteId === extra.id);
    expect(parada).toMatchObject({ origem: 'manual', fixado: true });

    r = await t.api.post(`/rotas/planos/${plano.id}/paradas`, { clienteId: extra.id, dia: QUA }).expect(409);
    expect(r.body.details).toEqual({ diaAtual: TER });

    r = await t.api.post(`/rotas/planos/${plano.id}/paradas`, { clienteId: extra.id, dia: QUA, mover: true }).expect(200);
    plano = r.body;
    expect(diaDoCliente(plano, extra.id)).toBe(QUA);
    expect(paradas(plano).filter((id) => id === extra.id)).toHaveLength(1);
    expect(plano.alteracoes.map((a) => a.acao)).toEqual(['incluir', 'mover']);
  });

  it('cliente sem localização não entra na rota', async () => {
    const clientes = (await t.api.get('/clientes?pageSize=500').expect(200)).body as Paginated<Cliente>;
    const semPino = clientes.items.find((c) => !c.localizacao)!;
    const r = await t.api.post(`/rotas/planos/${plano.id}/paradas`, { clienteId: semPino.id, dia: TER }).expect(400);
    expect(r.body.message).toMatch(/localização/);
  });

  it('replanejar preserva a parada fixada e não traz de volta clientes removidos', async () => {
    const sugerido = plano.dias.flatMap((d) => d.paradas).find((p) => !p.fixado);
    if (sugerido) {
      const r = await t.api.delete(`/rotas/planos/${plano.id}/paradas/${sugerido.clienteId}`).expect(200);
      expect(r.body.excluidos).toContain(sugerido.clienteId);
      expect(r.body.naoAtribuidos).toContainEqual(expect.objectContaining({ clienteId: sugerido.clienteId, motivo: 'removido_manual' }));
    }
    const r = await t.api.post(`/rotas/planos/${plano.id}/replanejar`, {}).expect(200);
    plano = r.body;
    expect(diaDoCliente(plano, extra.id)).toBe(QUA);
    if (sugerido) expect(paradas(plano)).not.toContain(sugerido.clienteId);
    const ids = paradas(plano);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('replanejar com outros dias libera paradas fixadas em dias removidos', async () => {
    const r = await t.api.post(`/rotas/planos/${plano.id}/replanejar`, { dias: [TER, QUI] }).expect(200);
    expect(r.body.diasSelecionados).toEqual([TER, QUI]);
    expect(diaDoCliente(r.body, extra.id)).toBeNull();
    expect(r.body.naoAtribuidos).toContainEqual(expect.objectContaining({ clienteId: extra.id, motivo: 'dia_removido' }));
  });

  it('restaura a sugestão original', async () => {
    const r = await t.api.post(`/rotas/planos/${plano.id}/restaurar-original`).expect(200);
    expect(r.body.diasSelecionados).toEqual([TER, QUA, QUI]);
    expect(r.body.dias.map((d: { paradas: { clienteId: string }[] }) => d.paradas.map((p) => p.clienteId))).toEqual(
      r.body.original.dias.map((d: { paradas: { clienteId: string }[] }) => d.paradas.map((p) => p.clienteId)),
    );
    expect(r.body.excluidos).toEqual([]);
  });

  it('fixa e desafixa uma parada', async () => {
    const atual = (await t.api.get(`/rotas/planos/${plano.id}`).expect(200)).body as PlanoRota;
    const alvo = atual.dias.flatMap((d) => d.paradas)[0];
    const r = await t.api.patch(`/rotas/planos/${plano.id}/paradas/${alvo.clienteId}`, { fixado: !alvo.fixado }).expect(200);
    const depois = (r.body as PlanoRota).dias.flatMap((d) => d.paradas).find((p) => p.clienteId === alvo.clienteId)!;
    expect(depois.fixado).toBe(!alvo.fixado);
    await t.api.patch(`/rotas/planos/${plano.id}/paradas/nao-existe`, { fixado: true }).expect(404);
  });

  it('salva, lista e exclui', async () => {
    await t.api.put(`/rotas/planos/${plano.id}`, { status: 'salvo', observacoes: 'Confirmar com os clientes até sexta.' }).expect(200);
    const lista = await t.api.get('/rotas/planos').expect(200);
    expect(lista.body).toContainEqual(expect.objectContaining({ id: plano.id, status: 'salvo' }));
    expect(lista.body[0]).not.toHaveProperty('candidatos');
    await t.api.delete(`/rotas/planos/${plano.id}`).expect(204);
    await t.api.get(`/rotas/planos/${plano.id}`).expect(404);
  });
});

describe('fábrica obrigatória', () => {
  it('sem as coordenadas da fábrica, planejar responde 400', async () => {
    await t.api.put('/logistica/config', { fabrica: { lat: null, lng: null } }).expect(200);
    const r = await t.api.post('/rotas/planos', { dias: [TER] }).expect(400);
    expect(r.body.message).toMatch(/fábrica/);
  });
});
