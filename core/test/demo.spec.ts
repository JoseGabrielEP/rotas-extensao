import { gerarDadosDemo } from '../src/demo';

const HOJE = new Date(2026, 10, 2, 12);

describe('dados demo', () => {
  it('é determinístico para a mesma data', () => {
    expect(gerarDadosDemo(HOJE)).toEqual(gerarDadosDemo(HOJE));
  });

  it('gera 48 clientes, 6 deles sem localização, e 12 produtos', () => {
    const d = gerarDadosDemo(HOJE);
    expect(d.clientes).toHaveLength(48);
    expect(d.clientes.filter((c) => !c.localizacao)).toHaveLength(6);
    expect(d.produtos).toHaveLength(12);
    expect(d.produtos.filter((p) => p.custoUnitario == null)).toHaveLength(1);
    expect(new Set(d.clientes.map((c) => c.nomeFantasia)).size).toBe(48);
  });

  it('gera uma quantidade realista de pedidos, todos de clientes existentes', () => {
    const d = gerarDadosDemo(HOJE);
    const ids = new Set(d.clientes.map((c) => c.id));
    expect(d.pedidos.length).toBeGreaterThan(500);
    expect(d.pedidos.length).toBeLessThan(1400);
    expect(d.pedidos.every((p) => p.clienteId && ids.has(p.clienteId))).toBe(true);
  });

  it('não contém termos que identifiquem organizações reais', () => {
    const proibidos = new RegExp(['merc' + 'os', 'sand' + 'box', '5258' + '5', 'to' + 'p ra'].join('|'), 'i');
    expect(JSON.stringify(gerarDadosDemo(HOJE))).not.toMatch(proibidos);
  });
});
