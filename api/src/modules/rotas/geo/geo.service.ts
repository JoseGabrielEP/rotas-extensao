import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { chavePonto, matrizEstimada, type GeoPonto, type MatrizComFonte, type SugestaoGeo, type UsoGeoDia } from '@rotas-extensao/core';
import { format, subDays } from 'date-fns';
import { MemoriaStore, type CacheOrigem } from '../../../common/store/memoria.store';
import { GEO_PROVIDER, GeoIndisponivelError, type GeoProvider } from './geo-provider';

/** Validade das distâncias em cache (a malha viária muda pouco). */
const CACHE_DIAS = 30;
const MAX_DESTINOS_POR_ORIGEM = 600;
const CONFIG_USO = 'usoGeo';
const DIAS_USO = 31;

const diaEpoch = () => Math.floor(Date.now() / 86_400_000);

@Injectable()
export class GeoService {
  private readonly logger = new Logger('GeoService');

  constructor(
    @Inject(GEO_PROVIDER) private readonly provider: GeoProvider,
    private readonly store: MemoriaStore,
  ) {}

  get fonte() {
    return this.provider.nome;
  }

  async geocodificar(texto: string): Promise<SugestaoGeo[]> {
    try {
      const r = await this.provider.geocodificar(texto);
      await this.contar({ geocodificacoes: 1 });
      return r;
    } catch (e) {
      if (!(e instanceof GeoIndisponivelError)) throw e;
      if (this.provider.nome !== 'estimativa') await this.contar({ falhas: 1 });
      throw new ServiceUnavailableException(e.message);
    }
  }

  /**
   * Matriz entre os pontos, reaproveitando o cache por par. Se o serviço falhar, cai para a
   * estimativa em linha reta e devolve um alerta (o planejamento continua, sinalizado).
   */
  async matriz(pontos: GeoPonto[], velocidadeKmh: number): Promise<MatrizComFonte> {
    if (this.provider.nome === 'estimativa') return { matriz: matrizEstimada(pontos, velocidadeKmh), fonte: 'estimativa', alerta: null };

    const chaves = pontos.map(chavePonto);
    const repo = this.store.geoCache;
    const caches = await Promise.all(chaves.map((k) => repo.get(k)));
    const validade = diaEpoch() - CACHE_DIAS;
    const distM = pontos.map(() => pontos.map(() => 0));
    const durS = pontos.map(() => pontos.map(() => 0));
    let completo = true;
    chaves.forEach((a, i) =>
      chaves.forEach((b, j) => {
        if (i === j || a === b) return;
        const v = caches[i]?.destinos[b];
        if (!v || v[2] < validade) completo = false;
        else [distM[i][j], durS[i][j]] = v;
      }),
    );
    if (completo) return { matriz: { distM, durS }, fonte: 'ors', alerta: null };

    try {
      const m = await this.provider.matriz(pontos, { velocidadeKmh });
      await this.contar({ matrizes: 1, elementos: pontos.length * pontos.length });
      const hoje = diaEpoch();
      // Pares estimados (ponto fora da área do mapa) não vão para o cache: são refeitos se a área mudar.
      const fora = new Set(m.foraDaArea ?? []);
      await Promise.all(
        chaves.map(async (a, i) => {
          if (fora.has(i)) return;
          const destinos: CacheOrigem['destinos'] = { ...(caches[i]?.destinos ?? {}) };
          chaves.forEach((b, j) => i !== j && a !== b && !fora.has(j) && (destinos[b] = [m.distM[i][j], m.durS[i][j], hoje]));
          const recentes = Object.entries(destinos).sort((x, y) => y[1][2] - x[1][2]).slice(0, MAX_DESTINOS_POR_ORIGEM);
          await repo.set(a, { id: a, destinos: Object.fromEntries(recentes) });
        }),
      );
      const alerta = fora.size
        ? `Serviço de mapas não cobre ${fora.size} ponto(s) (fora da área do mapa): distâncias estimadas em linha reta para eles.`
        : null;
      return { matriz: { distM: m.distM, durS: m.durS }, fonte: 'ors', alerta };
    } catch (e) {
      if (!(e instanceof GeoIndisponivelError)) throw e;
      this.logger.warn(`Matriz indisponível, usando estimativa: ${e.message}`);
      await this.contar({ falhas: 1 });
      return {
        matriz: matrizEstimada(pontos, velocidadeKmh),
        fonte: 'estimativa',
        alerta: 'Serviço de mapas indisponível: distâncias e tempos estimados em linha reta. Replaneje quando o serviço voltar.',
      };
    }
  }

  /** Trajeto pelas ruas; null em caso de falha (o mapa liga as paradas em linha reta). */
  async trajeto(pontos: GeoPonto[]): Promise<[number, number][] | null> {
    if (this.provider.nome === 'estimativa' || pontos.length < 2) return null;
    try {
      const r = await this.provider.trajeto(pontos);
      await this.contar({ rotas: 1 });
      return r;
    } catch (e) {
      if (!(e instanceof GeoIndisponivelError)) throw e;
      this.logger.warn(`Trajeto indisponível: ${e.message}`);
      await this.contar({ falhas: 1 });
      return null;
    }
  }

  async uso(): Promise<UsoGeoDia[]> {
    const uso = (await this.store.getConfig<Record<string, UsoGeoDia>>(CONFIG_USO)) ?? {};
    return Object.values(uso).sort((a, b) => b.data.localeCompare(a.data));
  }

  /** Contador diário de chamadas (para acompanhar a cota do plano gratuito). */
  private async contar(inc: Partial<Omit<UsoGeoDia, 'data'>>) {
    const hoje = format(new Date(), 'yyyy-MM-dd');
    const limite = format(subDays(new Date(), DIAS_USO), 'yyyy-MM-dd');
    const uso = (await this.store.getConfig<Record<string, UsoGeoDia>>(CONFIG_USO)) ?? {};
    const dia = uso[hoje] ?? { data: hoje, matrizes: 0, elementos: 0, rotas: 0, geocodificacoes: 0, falhas: 0 };
    for (const [k, v] of Object.entries(inc) as [keyof typeof inc, number][]) dia[k] += v;
    const recentes = Object.fromEntries(Object.entries({ ...uso, [hoje]: dia }).filter(([d]) => d >= limite));
    await this.store.saveConfig(CONFIG_USO, recentes);
  }
}
