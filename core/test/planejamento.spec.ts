import { addDays, format, startOfWeek } from 'date-fns';
import { gerarDadosDemo } from '../src/demo';
import {
  ErroRegra, exigirFabrica, geoEstimado, LOGISTICA_PADRAO, planejarSemana, preverClientes, validarDias,
} from '../src/planejamento';

const REF = new Date(2026, 10, 2, 12); // segunda, 02/11/2026
const AGORA = '2026-11-02T15:00:00.000Z';
const dia = (d: Date) => format(d, 'yyyy-MM-dd');
const TER = '2026-11-10';
const QUA = '2026-11-11';

const entrada = (dias: string[], referencia = REF) => {
  const dados = gerarDadosDemo(referencia);
  return { dados, dias, config: dados.config, fixas: [], info: new Map(), excluidos: [], anteriores: [], geo: geoEstimado, referencia, agora: AGORA };
};

describe('planejarSemana (dados demo, distâncias estimadas)', () => {
  it('planeja só os dias pedidos, sem repetir clientes, e avisa que a distância é em linha reta', async () => {
    const plano = await planejarSemana(entrada([TER, QUA]));
    expect(plano.dias.map((d) => d.data)).toEqual([TER, QUA]);
    const paradas = plano.dias.flatMap((d) => d.paradas.map((p) => p.clienteId));
    expect(paradas.length).toBeGreaterThan(0);
    expect(new Set(paradas).size).toBe(paradas.length);
    expect(plano.fonteDistancias).toBe('estimativa');
    expect(plano.alertas.some((a) => /linha reta/.test(a))).toBe(true);
    expect(plano.semanaInicio).toBe('2026-11-09');
    expect(plano.matriz.ids[0]).toBe('__fabrica__');
  });

  it('não lista como não atribuído quem entrou numa parada', async () => {
    const plano = await planejarSemana(entrada([TER, QUA]));
    const paradas = new Set(plano.dias.flatMap((d) => d.paradas.map((p) => p.clienteId)));
    expect(plano.naoAtribuidos.filter((n) => paradas.has(n.clienteId))).toEqual([]);
  });

  it('é determinístico com o mesmo agora e a mesma referência', async () => {
    expect(await planejarSemana(entrada([TER, QUA]))).toEqual(await planejarSemana(entrada([TER, QUA])));
  });

  it('parametros.geradoEm recebe o valor de agora', async () => {
    expect((await planejarSemana(entrada([TER]))).parametros.geradoEm).toBe(AGORA);
  });

  it.each([0, 1, 2, 3, 4, 5, 6])('robustez do demo: hoje + %i dias tem candidato de prioridade alta e parada', async (n) => {
    const hoje = addDays(REF, n);
    const proximaSegunda = startOfWeek(addDays(hoje, 7), { weekStartsOn: 1 });
    const dias = [2, 3, 4].map((k) => dia(addDays(proximaSegunda, k - 1)));
    const e = entrada(dias, hoje);
    const previsoes = preverClientes(e.dados, dias, e.config, { referencia: hoje });
    expect(previsoes.some((p) => p.prioridade === 'alta')).toBe(true);
    const plano = await planejarSemana(e);
    expect(plano.dias.flatMap((d) => d.paradas).length).toBeGreaterThanOrEqual(1);
  });
});

describe('regras', () => {
  it('validarDias rejeita dias de semanas diferentes e lista vazia', () => {
    expect(() => validarDias(['2026-11-10', '2026-11-17'])).toThrow(ErroRegra);
    expect(() => validarDias([])).toThrow(/ao menos um dia/);
    expect(validarDias(['2026-11-11', '2026-11-10', '2026-11-10'])).toEqual(['2026-11-10', '2026-11-11']);
  });

  it('exigirFabrica lança ErroRegra sem coordenadas e menciona a fábrica', () => {
    expect(() => exigirFabrica(LOGISTICA_PADRAO)).toThrow(ErroRegra);
    expect(() => exigirFabrica(LOGISTICA_PADRAO)).toThrow(/fábrica/);
    expect(() => exigirFabrica({ ...LOGISTICA_PADRAO, fabrica: { ...LOGISTICA_PADRAO.fabrica, lat: 1, lng: 2 } })).not.toThrow();
  });

  it('ErroRegra tem name estável', () => {
    expect(new ErroRegra('x').name).toBe('ErroRegra');
    expect(new ErroRegra('x')).toBeInstanceOf(Error);
  });
});
