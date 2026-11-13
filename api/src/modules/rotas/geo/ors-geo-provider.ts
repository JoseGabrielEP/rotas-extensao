// Cliente do openrouteservice (https://openrouteservice.org). Funciona com a API hospedada
// (plano Standard gratuito, exige chave) e com uma instância própria via Docker (sem chave).
// Endpoints usados: /v2/matrix, /v2/directions (GeoJSON) e /geocode/search (só no hospedado).
import { estimarTrecho, matrizEstimada, type GeoPonto, type Matriz, type SugestaoGeo } from '@rotas-extensao/core';
import { GeoIndisponivelError, type GeoProvider } from './geo-provider';

export interface OrsOpcoes {
  baseUrl: string;
  apiKey?: string;
  /** driving-car | driving-hgv (caminhão) */
  perfil: string;
  timeoutMs?: number;
  /** Máximo de origens × destinos por requisição (limite do plano gratuito: 3.500). */
  maxElementos?: number;
  fetchFn?: typeof fetch;
}

/** O plano gratuito aceita no máximo 50 pontos por trajeto. */
const MAX_PONTOS_TRAJETO = 50;
const MAX_PONTOS_GEOMETRIA = 2000;
const TENTATIVAS = 3;

const lngLat = (p: GeoPonto) => [p.lng, p.lat];
const r5 = (n: number) => Math.round(n * 1e5) / 1e5;

/**
 * Pontos recusados pelo erro 6010 ("point(s) [..] out of bounds: lat,lng; lat,lng").
 * Identifica pelas coordenadas da mensagem: os índices dela são relativos a sources/destinations do lote.
 */
function pontosForaDaArea(e: unknown, pontos: GeoPonto[]): Set<number> {
  const fora = new Set<number>();
  if (!(e instanceof GeoIndisponivelError) || !e.corpo) return fora;
  let erro: { code?: number; message?: string } | undefined;
  try {
    erro = (JSON.parse(e.corpo) as { error?: typeof erro }).error;
  } catch {
    return fora;
  }
  if (erro?.code !== 6010 || !erro.message) return fora;
  for (const [, lat, lng] of erro.message.matchAll(/(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/g)) {
    pontos.forEach((p, i) => {
      if (Math.abs(p.lat - Number(lat)) < 1e-4 && Math.abs(p.lng - Number(lng)) < 1e-4) fora.add(i);
    });
  }
  return fora;
}

export class OrsGeoProvider implements GeoProvider {
  readonly nome = 'ors' as const;
  private readonly fetchFn: typeof fetch;

  constructor(private readonly o: OrsOpcoes) {
    this.fetchFn = o.fetchFn ?? fetch;
  }

  private async chamar<T>(caminho: string, init: { method: 'GET' | 'POST'; body?: unknown }): Promise<T> {
    const url = `${this.o.baseUrl.replace(/\/$/, '')}${caminho}`;
    let ultimoErro: unknown;
    for (let tentativa = 0; tentativa < TENTATIVAS; tentativa++) {
      if (tentativa) await new Promise((r) => setTimeout(r, 400 * 2 ** tentativa));
      try {
        const res = await this.fetchFn(url, {
          method: init.method,
          headers: {
            Accept: 'application/json, application/geo+json',
            ...(init.body ? { 'Content-Type': 'application/json' } : {}),
            ...(this.o.apiKey ? { Authorization: this.o.apiKey } : {}),
          },
          body: init.body ? JSON.stringify(init.body) : undefined,
          signal: AbortSignal.timeout(this.o.timeoutMs ?? 20_000),
        });
        if (res.ok) return (await res.json()) as T;
        const texto = await res.text().catch(() => '');
        ultimoErro = new GeoIndisponivelError(`openrouteservice respondeu ${res.status}: ${texto.slice(0, 200)}`, texto);
        // 429 (cota) e 5xx podem ser temporários; os demais não adianta repetir.
        if (res.status !== 429 && res.status < 500) break;
      } catch (e) {
        ultimoErro = e;
      }
    }
    throw ultimoErro instanceof GeoIndisponivelError ? ultimoErro : new GeoIndisponivelError(`Falha ao contatar o openrouteservice: ${String(ultimoErro)}`);
  }

  async geocodificar(texto: string): Promise<SugestaoGeo[]> {
    const q = new URLSearchParams({ text: texto, 'boundary.country': 'BR', size: '5' });
    const r = await this.chamar<{ features?: { geometry: { coordinates: [number, number] }; properties: { label?: string; confidence?: number } }[] }>(
      `/geocode/search?${q}`,
      { method: 'GET' },
    );
    return (r.features ?? []).map((f) => ({
      lat: r5(f.geometry.coordinates[1]),
      lng: r5(f.geometry.coordinates[0]),
      rotulo: f.properties.label ?? texto,
      confianca: f.properties.confidence ?? null,
    }));
  }

  async matriz(pontos: GeoPonto[], opcoes: { velocidadeKmh: number }): Promise<Matriz & { foraDaArea?: number[] }> {
    try {
      return await this.matrizEmLotes(pontos, opcoes);
    } catch (e) {
      // Um ponto fora da área do mapa (instância própria com recorte regional) derruba a matriz
      // inteira. Refaz sem esses pontos e estima só os pares que os envolvem.
      const fora = pontosForaDaArea(e, pontos);
      if (!fora.size || fora.size >= pontos.length - 1) throw e;
      const dentro = pontos.map((_, i) => i).filter((i) => !fora.has(i));
      const parcial = await this.matrizEmLotes(dentro.map((i) => pontos[i]), opcoes);
      const m = matrizEstimada(pontos, opcoes.velocidadeKmh);
      dentro.forEach((i, a) =>
        dentro.forEach((j, b) => {
          m.distM[i][j] = parcial.distM[a][b];
          m.durS[i][j] = parcial.durS[a][b];
        }),
      );
      return { ...m, foraDaArea: [...fora].sort((a, b) => a - b) };
    }
  }

  private async matrizEmLotes(pontos: GeoPonto[], { velocidadeKmh }: { velocidadeKmh: number }): Promise<Matriz> {
    const n = pontos.length;
    const distM = pontos.map(() => pontos.map(() => 0));
    const durS = pontos.map(() => pontos.map(() => 0));
    if (n < 2) return { distM, durS };
    const linhasPorLote = Math.max(1, Math.floor((this.o.maxElementos ?? 3500) / n));
    const destinos = pontos.map((_, i) => i);
    for (let ini = 0; ini < n; ini += linhasPorLote) {
      const origens = destinos.slice(ini, ini + linhasPorLote);
      const r = await this.chamar<{ distances?: (number | null)[][]; durations?: (number | null)[][] }>(`/v2/matrix/${this.o.perfil}`, {
        method: 'POST',
        body: { locations: pontos.map(lngLat), sources: origens, destinations: destinos, metrics: ['distance', 'duration'], units: 'm' },
      });
      origens.forEach((i, k) =>
        destinos.forEach((j) => {
          if (i === j) return;
          const d = r.distances?.[k]?.[j];
          const t = r.durations?.[k]?.[j];
          // Par sem rota (ponto fora da malha viária): usa a estimativa só para esse par.
          const est = d == null || t == null ? estimarTrecho(pontos[i], pontos[j], velocidadeKmh) : null;
          distM[i][j] = Math.round(est?.distM ?? d!);
          durS[i][j] = Math.round(est?.durS ?? t!);
        }),
      );
    }
    return { distM, durS };
  }

  async trajeto(pontos: GeoPonto[]): Promise<[number, number][] | null> {
    if (pontos.length < 2) return null;
    const coords: [number, number][] = [];
    // Trechos de até 50 pontos, encadeados pelo último ponto de cada trecho.
    for (let ini = 0; ini < pontos.length - 1; ini += MAX_PONTOS_TRAJETO - 1) {
      const parte = pontos.slice(ini, ini + MAX_PONTOS_TRAJETO);
      const r = await this.chamar<{ features?: { geometry: { coordinates: [number, number][] } }[] }>(`/v2/directions/${this.o.perfil}/geojson`, {
        method: 'POST',
        body: { coordinates: parte.map(lngLat), instructions: false, geometry_simplify: true },
      });
      const linha = r.features?.[0]?.geometry.coordinates ?? [];
      coords.push(...linha.map(([lng, lat]) => [r5(lat), r5(lng)] as [number, number]));
    }
    if (coords.length <= MAX_PONTOS_GEOMETRIA) return coords;
    const passo = Math.ceil(coords.length / MAX_PONTOS_GEOMETRIA);
    return coords.filter((_, i) => i % passo === 0 || i === coords.length - 1);
  }
}
