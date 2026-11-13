process.env.TZ ??= 'America/Sao_Paulo';

/**
 * Simula o planejamento de rotas sobre os dados fictícios do core, sem subir a API.
 *
 *   npm run rotas:simular                                   # próxima semana, terça a quinta
 *   npm run rotas:simular -- --dias 2026-11-10,2026-11-12   # dias específicos (mesma semana)
 *   npm run rotas:simular -- --estrategia rentabilidade     # logistica | equilibrada | rentabilidade
 *   npm run rotas:simular -- --sem-custos                   # simula uma operação sem custos cadastrados
 *
 * Distâncias: usa sempre a estimativa em linha reta (× fator de sinuosidade).
 */
import {
  diaCurto, exigirFabrica, gerarDadosDemo, geoEstimado, mesclarConfig, planejarSemana, validarDias,
  type EstrategiaRota, type PlanoCalculado,
} from '@rotas-extensao/core';
import { addDays, addWeeks, format, startOfWeek } from 'date-fns';

function argumento(nome: string) {
  const i = process.argv.indexOf(`--${nome}`);
  return i >= 0 ? (process.argv[i + 1] ?? '') : undefined;
}

const km = (m: number) => `${(m / 1000).toFixed(0)} km`;
const horas = (s: number) => `${Math.floor(s / 3600)}h${String(Math.round((s % 3600) / 60)).padStart(2, '0')}`;
const reais = (v: number | null) => (v == null ? '—' : `R$ ${v.toFixed(2)}`);

function imprimir(plano: PlanoCalculado, nome: string) {
  console.log(`\n=== ${nome} — dias ${plano.diasSelecionados.join(', ')} (distâncias: ${plano.fonteDistancias}) ===`);
  for (const a of plano.alertas) console.log(`  ! ${a}`);

  console.log('\nCandidatos (estimativas, não confirmações):');
  console.table(
    plano.candidatos
      .filter((c) => c.prioridade !== 'baixa')
      .slice(0, 15)
      .map((c) => ({
        cliente: c.clienteNome.slice(0, 26),
        cidade: c.cidade,
        prioridade: c.prioridade,
        confianca: c.confianca,
        ultima: c.ultimaCompraEm,
        ciclo: c.intervaloMedianoDias,
        provavel: c.dataProvavel,
        kg: c.pesoEstKg,
        margem: c.margemEst,
      })),
  );

  for (const d of plano.dias) {
    const m = d.metricas;
    console.log(
      `\n${d.data}: ${m.paradas} paradas, ${km(m.distanciaM)}, ${horas(m.duracaoS)}, ${m.pesoKg} kg` +
        `${m.ocupacaoPercent != null ? ` (${m.ocupacaoPercent}% da capacidade)` : ''}` +
        ` | custo ${reais(m.custo)} | margem ${reais(m.margem)} | resultado ${reais(m.resultado)}`,
    );
    for (const p of d.paradas) {
      console.log(`  ${p.ordem}. ${p.chegadaEst ?? '--:--'}  ${p.clienteNome}  (+${km(p.distanciaAnteriorM)}, ${p.pesoEstKg ?? '?'} kg)`);
    }
  }

  const t = plano.totais;
  console.log(`\nSemana: ${t.paradas} paradas, ${km(t.distanciaM)}, ${horas(t.duracaoS)} | custo ${reais(t.custo)} | margem ${reais(t.margem)} | resultado ${reais(t.resultado)}`);

  if (plano.naoAtribuidos.length) {
    console.log('\nNão atribuídos:');
    console.table(plano.naoAtribuidos.slice(0, 20).map((n) => ({ cliente: n.clienteNome.slice(0, 26), motivo: n.motivo, detalhe: n.detalhe.slice(0, 90) })));
  }
}

async function main() {
  const dados = gerarDadosDemo();
  let config = dados.config;
  if (process.argv.includes('--sem-custos')) {
    config = mesclarConfig(config, { custos: { porKm: null, porHora: null, fixoViagem: null } });
  }
  const estrategia = argumento('estrategia') as EstrategiaRota | undefined;
  if (estrategia) config = { ...config, estrategia };

  const proximaSegunda = startOfWeek(addWeeks(new Date(), 1), { weekStartsOn: 1 });
  const dias = validarDias(argumento('dias')?.split(',') ?? [1, 2, 3].map((n) => format(addDays(proximaSegunda, n), 'yyyy-MM-dd')));
  exigirFabrica(config);

  const inicio = Date.now();
  const plano = await planejarSemana({ dados, dias, config, fixas: [], info: new Map(), excluidos: [], anteriores: [], geo: geoEstimado });
  imprimir(plano, `Semana de ${diaCurto(plano.semanaInicio)}`);
  console.log(`\nCalculado em ${Date.now() - inicio} ms.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
