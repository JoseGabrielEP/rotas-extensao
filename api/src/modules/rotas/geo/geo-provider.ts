import { matrizEstimada, type GeoPonto, type Matriz, type SugestaoGeo } from '@rotas-extensao/core';

/**
 * Porta para o serviço de mapas. O domínio (previsão, otimizador) nunca fala com ela:
 * só recebe a matriz pronta. Trocar de provedor (ORS hospedado, ORS/OSRM próprios ou
 * Google) é implementar esta interface.
 */
export interface GeoProvider {
  readonly nome: 'ors' | 'estimativa';
  geocodificar(texto: string): Promise<SugestaoGeo[]>;
  /**
   * Matriz completa entre os pontos (distância em m, duração em s). `foraDaArea`: índices dos pontos
   * que o provedor não cobre; os pares que os envolvem vêm estimados em linha reta.
   */
  matriz(pontos: GeoPonto[], opcoes: { velocidadeKmh: number }): Promise<Matriz & { foraDaArea?: number[] }>;
  /** Trajeto pelas ruas, como [lat, lng]; null quando o provedor não desenha trajetos. */
  trajeto(pontos: GeoPonto[]): Promise<[number, number][] | null>;
}

export const GEO_PROVIDER = Symbol('GEO_PROVIDER');

/** Falha do serviço externo (rede, cota, indisponibilidade). Nunca altera dados do sistema. */
export class GeoIndisponivelError extends Error {
  /** Corpo da resposta de erro do provedor, quando houver (para tratar erros específicos). */
  constructor(
    message: string,
    readonly corpo?: string,
  ) {
    super(message);
  }
}

/** Sem serviço de mapas: linha reta × fator de sinuosidade, à velocidade média configurada. */
export class EstimativaGeoProvider implements GeoProvider {
  readonly nome = 'estimativa' as const;

  async geocodificar(): Promise<SugestaoGeo[]> {
    throw new GeoIndisponivelError('Busca de endereço indisponível sem serviço de mapas (configure ORS_API_KEY). Posicione o pino no mapa.');
  }

  async matriz(pontos: GeoPonto[], { velocidadeKmh }: { velocidadeKmh: number }) {
    return matrizEstimada(pontos, velocidadeKmh);
  }

  async trajeto() {
    return null;
  }
}
