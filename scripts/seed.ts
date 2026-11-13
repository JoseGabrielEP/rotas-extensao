process.env.TZ ??= 'America/Sao_Paulo';

/**
 * Popula a API rodando localmente com planejamentos de exemplo, para testar a tela sem montar tudo à mão.
 *
 *   npm run dev:api          # em um terminal (a API já sobe com clientes e pedidos fictícios)
 *   npm run seed             # em outro terminal
 *   npm run seed -- --forcar # cria de novo mesmo se já houver planejamentos
 *
 * Outra URL: API_URL=http://localhost:3000/api npm run seed
 *
 * Os planejamentos ficam só na memória da API: ao reiniciá-la, rode o seed de novo.
 */

const API = (process.env.API_URL ?? 'http://localhost:3000/api').replace(/\/$/, '');
const FORCAR = process.argv.includes('--forcar');

type Estrategia = 'logistica' | 'equilibrada' | 'rentabilidade';
interface Metricas { paradas: number; distanciaM: number; duracaoS: number; resultado: number | null }
interface Plano { id: string; nome: string; diasSelecionados: string[]; totais: Metricas; fonteDistancias: string }

/** Data local no formato AAAA-MM-DD. */
const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Dias da semana `semanas` à frente (0 = segunda, 4 = sexta). */
function diasDaSemana(semanas: number, indices: number[]): string[] {
  const hoje = new Date();
  const segunda = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  segunda.setDate(segunda.getDate() - ((segunda.getDay() + 6) % 7) + 7 * semanas);
  return indices.map((i) => iso(new Date(segunda.getFullYear(), segunda.getMonth(), segunda.getDate() + i)));
}

async function chamar<T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
  const res = await fetch(`${API}${caminho}`, {
    method: metodo,
    headers: corpo ? { 'Content-Type': 'application/json' } : undefined,
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const texto = await res.text();
  if (!res.ok) throw new Error(`${metodo} ${caminho} → ${res.status}: ${texto.slice(0, 300)}`);
  return (texto ? JSON.parse(texto) : undefined) as T;
}

async function aguardarApi(tentativas = 30) {
  for (let i = 0; i < tentativas; i++) {
    try {
      await chamar('GET', '/health');
      return;
    } catch {
      if (i === 0) console.log(`Aguardando a API em ${API} ...`);
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  throw new Error(`A API não respondeu em ${API}. Suba-a antes com "npm run dev:api".`);
}

const CENARIOS: { nome: string; dias: string[]; estrategia: Estrategia; salvar?: string }[] = [
  {
    nome: 'Próxima semana (ter–qui) · equilibrada',
    dias: diasDaSemana(1, [1, 2, 3]),
    estrategia: 'equilibrada',
    salvar: 'Exemplo gerado pelo seed: planejamento salvo, pronto para o contato comercial.',
  },
  {
    nome: 'Daqui a 2 semanas (seg, qua, sex) · rentabilidade',
    dias: diasDaSemana(2, [0, 2, 4]),
    estrategia: 'rentabilidade',
  },
  {
    nome: 'Daqui a 3 semanas (seg–sex) · logística',
    dias: diasDaSemana(3, [0, 1, 2, 3, 4]),
    estrategia: 'logistica',
  },
];

const km = (m: number) => `${(m / 1000).toFixed(0)} km`;
const reais = (v: number | null) => (v == null ? '—' : `R$ ${v.toFixed(2)}`);

async function main() {
  await aguardarApi();

  const existentes = await chamar<unknown[]>('GET', '/rotas/planos');
  if (existentes.length && !FORCAR) {
    console.log(`A API já tem ${existentes.length} planejamento(s). Nada foi criado (use "npm run seed -- --forcar" para criar mesmo assim).`);
    return;
  }

  for (const c of CENARIOS) {
    let plano = await chamar<Plano>('POST', '/rotas/planos', { nome: c.nome, dias: c.dias, estrategia: c.estrategia });
    if (c.salvar) plano = await chamar<Plano>('PUT', `/rotas/planos/${plano.id}`, { status: 'salvo', observacoes: c.salvar });
    const t = plano.totais;
    console.log(
      `✓ ${plano.nome}: ${plano.diasSelecionados.join(', ')} | ${t.paradas} paradas, ${km(t.distanciaM)}, resultado ${reais(t.resultado)} (distâncias: ${plano.fonteDistancias})`,
    );
  }

  console.log('\nPronto. Abra http://localhost:5173 (npm run dev:web) para ver os planejamentos.');
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
