// Utilitários geográficos puros (sem I/O). As distâncias reais vêm do GeoProvider;
// a estimativa em linha reta serve de fallback explícito e de base para os testes.
import type { GeoPonto } from './types';

/** Matriz quadrada entre pontos: índice 0 = fábrica. Distância em metros, duração em segundos. */
export interface Matriz {
  distM: number[][];
  durS: number[][];
}

const RAIO_TERRA_M = 6_371_000;
/** Estradas raramente são retas: fator típico entre distância rodoviária e linha reta. */
export const FATOR_SINUOSIDADE = 1.3;

export function haversineM(a: GeoPonto, b: GeoPonto): number {
  const rad = (g: number) => (g * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * RAIO_TERRA_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Distância rodoviária estimada (linha reta × sinuosidade) e tempo à velocidade média. */
export function estimarTrecho(a: GeoPonto, b: GeoPonto, velocidadeKmh: number) {
  const distM = Math.round(haversineM(a, b) * FATOR_SINUOSIDADE);
  return { distM, durS: Math.round(distM / ((velocidadeKmh * 1000) / 3600)) };
}

export function matrizEstimada(pontos: GeoPonto[], velocidadeKmh: number): Matriz {
  const distM = pontos.map(() => pontos.map(() => 0));
  const durS = pontos.map(() => pontos.map(() => 0));
  pontos.forEach((a, i) =>
    pontos.forEach((b, j) => {
      if (i === j) return;
      const t = estimarTrecho(a, b, velocidadeKmh);
      distM[i][j] = t.distM;
      durS[i][j] = t.durS;
    }),
  );
  return { distM, durS };
}

/** Chave estável de um ponto para cache (≈1 m de precisão). */
export const chavePonto = (p: GeoPonto) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
