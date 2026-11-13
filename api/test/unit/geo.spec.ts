import { ServiceUnavailableException } from '@nestjs/common';
import { MemoriaStore } from '../../src/common/store/memoria.store';
import { EstimativaGeoProvider } from '../../src/modules/rotas/geo/geo-provider';
import { GeoService } from '../../src/modules/rotas/geo/geo.service';
import { OrsGeoProvider } from '../../src/modules/rotas/geo/ors-geo-provider';

const PONTOS = [
  { lat: -29.68, lng: -53.81 },
  { lat: -29.6, lng: -53.3 },
  { lat: -30.03, lng: -51.22 },
];

type Chamada = { url: string; body: { sources?: number[]; destinations?: number[]; coordinates?: number[][] } | null };

/** fetch falso: responde a matriz com distância = 1000 × (i + j) e registra as chamadas. */
function fetchFalso(respostas: Partial<Record<'status', number[]>> = {}) {
  const chamadas: Chamada[] = [];
  const status = [...(respostas.status ?? [])];
  const fn = (async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    chamadas.push({ url, body });
    const s = status.shift() ?? 200;
    if (s !== 200) return new Response('limite', { status: s });
    if (url.includes('/v2/matrix/')) {
      const linhas = body.sources as number[];
      const dist = linhas.map((i: number) => (body.destinations as number[]).map((j: number) => (i === 2 && j === 1 ? null : 1000 * (i + j))));
      return Response.json({ distances: dist, durations: dist.map((l: (number | null)[]) => l.map((v) => (v == null ? null : v / 10))) });
    }
    if (url.includes('/v2/directions/')) {
      return Response.json({ features: [{ geometry: { coordinates: body.coordinates } }] });
    }
    return Response.json({ features: [{ geometry: { coordinates: [-53.8, -29.7] }, properties: { label: 'Santa Maria, RS', confidence: 0.8 } }] });
  }) as typeof fetch;
  return { fn, chamadas };
}

/** Instância com recorte regional: recusa a matriz inteira se `fora` estiver entre os pontos (formato real do ORS 10). */
function foraDaArea(fora: { lat: number; lng: number }) {
  const base = fetchFalso();
  const chamadas: Chamada[] = [];
  const fn = (async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    if ((body?.locations as number[][] | undefined)?.some(([lng, lat]) => lat === fora.lat && lng === fora.lng)) {
      chamadas.push({ url, body });
      const msg = `Destination point(s) [2] out of bounds: ${fora.lat},${fora.lng}`;
      return Response.json({ error: { code: 6010, message: msg } }, { status: 404 });
    }
    const r = await base.fn(url, init);
    chamadas.push(base.chamadas.at(-1)!);
    return r;
  }) as typeof fetch;
  return { fn, chamadas };
}

describe('OrsGeoProvider', () => {
  it('divide a matriz em lotes pelo limite de elementos e estima pares sem rota', async () => {
    const f = fetchFalso();
    const ors = new OrsGeoProvider({ baseUrl: 'http://ors', perfil: 'driving-hgv', maxElementos: 6, fetchFn: f.fn });
    const m = await ors.matriz(PONTOS, { velocidadeKmh: 60 });
    expect(f.chamadas).toHaveLength(2); // 3×3 = 9 elementos, lotes de 2 origens
    expect(f.chamadas[0].url).toBe('http://ors/v2/matrix/driving-hgv');
    expect(m.distM[0][1]).toBe(1000);
    expect(m.distM[1][2]).toBe(3000);
    expect(m.distM[2][1]).toBeGreaterThan(0); // par sem rota: estimativa em linha reta
    expect(m.distM[2][1]).not.toBe(3000);
  });

  it('repete em 429 e desiste em 4xx', async () => {
    const ok = fetchFalso({ status: [429] });
    await new OrsGeoProvider({ baseUrl: 'http://ors', perfil: 'driving-car', fetchFn: ok.fn }).matriz(PONTOS, { velocidadeKmh: 60 });
    expect(ok.chamadas).toHaveLength(2);

    const ruim = fetchFalso({ status: [403, 200] });
    await expect(new OrsGeoProvider({ baseUrl: 'http://ors', perfil: 'driving-car', fetchFn: ruim.fn }).matriz(PONTOS, { velocidadeKmh: 60 })).rejects.toThrow(/403/);
    expect(ruim.chamadas).toHaveLength(1);
  });

  it('ponto fora da área do mapa (erro 6010): refaz a matriz sem ele e estima só os pares dele', async () => {
    const SP = { lat: -23.5505, lng: -46.6333 };
    const f = foraDaArea(SP);
    const m = await new OrsGeoProvider({ baseUrl: 'http://ors', perfil: 'driving-car', fetchFn: f.fn }).matriz([...PONTOS.slice(0, 2), SP], { velocidadeKmh: 60 });
    expect(f.chamadas).toHaveLength(2);
    expect(f.chamadas[1].body?.destinations).toEqual([0, 1]);
    expect(m.foraDaArea).toEqual([2]);
    expect(m.distM[0][1]).toBe(1000); // do serviço
    expect(m.distM[0][2]).toBeGreaterThan(600_000); // estimativa até São Paulo
  });

  it('converte trajeto e busca de endereço para [lat, lng]', async () => {
    const f = fetchFalso();
    const ors = new OrsGeoProvider({ baseUrl: 'http://ors/', perfil: 'driving-car', fetchFn: f.fn });
    expect(await ors.trajeto(PONTOS.slice(0, 2))).toEqual([
      [-29.68, -53.81],
      [-29.6, -53.3],
    ]);
    const [s] = await ors.geocodificar('Santa Maria');
    expect(s).toEqual({ lat: -29.7, lng: -53.8, rotulo: 'Santa Maria, RS', confianca: 0.8 });
    expect(f.chamadas.at(-1)!.url).toMatch(/^http:\/\/ors\/geocode\/search\?text=Santa\+Maria&boundary.country=BR/);
  });
});

describe('GeoService', () => {
  it('reaproveita o cache de distâncias e contabiliza o uso', async () => {
    const store = new MemoriaStore();
    const f = fetchFalso();
    const geo = new GeoService(new OrsGeoProvider({ baseUrl: 'http://ors', perfil: 'driving-car', fetchFn: f.fn }), store);
    const a = await geo.matriz(PONTOS, 60);
    const b = await geo.matriz(PONTOS, 60);
    expect(f.chamadas).toHaveLength(1);
    expect(b.matriz).toEqual(a.matriz);
    expect(b.fonte).toBe('ors');
    const [uso] = await geo.uso();
    expect(uso).toMatchObject({ matrizes: 1, elementos: 9 });
  });

  it('ponto fora da área do mapa: avisa e não guarda no cache os pares estimados', async () => {
    const SP = { lat: -23.5505, lng: -46.6333 };
    const f = foraDaArea(SP);
    const geo = new GeoService(new OrsGeoProvider({ baseUrl: 'http://ors', perfil: 'driving-car', fetchFn: f.fn }), new MemoriaStore());
    const r = await geo.matriz([...PONTOS.slice(0, 2), SP], 60);
    expect(r.fonte).toBe('ors');
    expect(r.alerta).toMatch(/não cobre 1 ponto/);
    expect(r.matriz).not.toHaveProperty('foraDaArea');
    await geo.matriz(PONTOS.slice(0, 2), 60); // pares entre pontos cobertos ficaram no cache
    expect(f.chamadas).toHaveLength(2);
  });

  it('com o serviço fora do ar, usa a estimativa e avisa (sem lançar erro)', async () => {
    const f = fetchFalso({ status: [503, 503, 503] });
    const geo = new GeoService(new OrsGeoProvider({ baseUrl: 'http://ors', perfil: 'driving-car', fetchFn: f.fn }), new MemoriaStore());
    const r = await geo.matriz(PONTOS, 60);
    expect(r.fonte).toBe('estimativa');
    expect(r.alerta).toMatch(/indisponível/);
  });

  it('sem serviço de mapas, a busca de endereço responde 503', async () => {
    const geo = new GeoService(new EstimativaGeoProvider(), new MemoriaStore());
    await expect(geo.geocodificar('Rua X')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
