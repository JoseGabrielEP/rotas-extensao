// Dados fictícios e determinísticos para demonstração, testes e simulação.
// Nada aqui descreve pessoas, empresas ou endereços reais: nomes são combinações genéricas
// e as coordenadas são os centros de municípios do Rio Grande do Sul (mais um ponto distante).
// Todas as datas são relativas a `hoje`; com a mesma data o resultado é idêntico.
import { addDays, startOfDay, subMonths } from 'date-fns';
import { LOGISTICA_PADRAO, type DadosComerciais } from './planejamento';
import type { Cliente, ConfigLogistica, Pedido, Produto } from './types';

export const EMPRESA_DEMO = { id: 'demo', nome: 'Distribuidora Exemplo' } as const;
export const USUARIO_DEMO = 'usuario-demo';

export const LOGISTICA_DEMO: ConfigLogistica = {
  ...LOGISTICA_PADRAO,
  fabrica: { nome: 'Centro de distribuição (exemplo)', endereco: 'Santa Maria - RS', lat: -29.6842, lng: -53.8069 },
  destinoFinal: 'fabrica',
  veiculo: { nome: 'Caminhão toco', capacidadeKg: 6000, duracaoMaxMin: 720, horaSaida: '06:30', tempoParadaMin: 25 },
  custos: { porKm: 3.2, porHora: 45, fixoViagem: null },
  estrategia: 'equilibrada',
  toleranciaDias: 4,
  velocidadeMediaKmh: 70,
  maxCandidatos: 40,
};

export interface DadosDemo extends DadosComerciais {
  empresa: typeof EMPRESA_DEMO;
  config: ConfigLogistica;
}

const SEMENTE = 4242;

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const round5 = (n: number) => Math.round(n * 1e5) / 1e5;

const PRODUTOS: [string, string, string, number, number][] = [
  ['p1', 'Arroz tipo 1, fardo 6×5 kg', 'Fd', 172.0, 30],
  ['p2', 'Feijão carioca, fardo 10×1 kg', 'Fd', 84.9, 10],
  ['p3', 'Açúcar refinado, fardo 10×1 kg', 'Fd', 49.9, 10],
  ['p4', 'Café torrado 500 g, caixa com 10', 'Cx', 189.0, 5],
  ['p5', 'Óleo de soja 900 ml, caixa com 20', 'Cx', 157.8, 18],
  ['p6', 'Macarrão espaguete 500 g, fardo com 20', 'Fd', 85.8, 10],
  ['p7', 'Farinha de trigo, fardo 10×1 kg', 'Fd', 54.9, 10],
  ['p8', 'Refrigerante 2 L, fardo com 6', 'Fd', 53.94, 12.5],
  ['p9', 'Água mineral 500 ml, fardo com 12', 'Fd', 17.88, 6.2],
  ['p10', 'Detergente 500 ml, caixa com 24', 'Cx', 57.36, 12.5],
  ['p11', 'Sabão em pó 1,6 kg, caixa com 10', 'Cx', 219.0, 16.5],
  ['p12', 'Papel higiênico 12 rolos, fardo com 4', 'Fd', 79.6, 4.8],
];

/** [cidade, UF, lat, lng, quantidade de clientes] */
const CIDADES: [string, string, number, number, number][] = [
  ['Santa Maria', 'RS', -29.6842, -53.8069, 10],
  ['Itaara', 'RS', -29.6011, -53.7653, 2],
  ['Silveira Martins', 'RS', -29.6467, -53.5906, 2],
  ['Restinga Sêca', 'RS', -29.8128, -53.3775, 3],
  ['Agudo', 'RS', -29.6447, -53.2517, 3],
  ['Faxinal do Soturno', 'RS', -29.5781, -53.4489, 2],
  ['São Sepé', 'RS', -30.1608, -53.565, 3],
  ['Caçapava do Sul', 'RS', -30.5128, -53.4917, 3],
  ['Cachoeira do Sul', 'RS', -30.0392, -52.8939, 4],
  ['Júlio de Castilhos', 'RS', -29.2269, -53.6772, 3],
  ['Santa Cruz do Sul', 'RS', -29.7178, -52.4258, 4],
  ['São Gabriel', 'RS', -30.3361, -54.3203, 3],
  ['Santiago', 'RS', -29.1917, -54.8672, 2],
  ['Cruz Alta', 'RS', -28.6389, -53.6064, 2],
  ['Porto Alegre', 'RS', -30.0346, -51.2177, 1],
  ['São Paulo', 'SP', -23.5505, -46.6333, 1],
];

const PREFIXOS = ['Supermercado', 'Mercado', 'Mini Mercado', 'Empório', 'Atacado', 'Armazém', 'Conveniência', 'Padaria', 'Mercearia', 'Casa'];
const NOMES = [
  'São Jorge', 'Do Bairro', 'Família', 'Estrela', 'Central', 'Nova Era', 'Pampa', 'Vitória', 'Boa Vista', 'Primavera',
  'Dois Irmãos', 'Real', 'Ideal', 'Gaúcho', 'Serrano', 'Litoral', 'Avenida', 'Progresso', 'União', 'Esperança',
  'Santa Rita', 'Ouro Verde', 'Jardim', 'Popular',
];

type Perfil = 'ativo' | 'recente' | 'antigo' | 'prospect';

/** Gera clientes, produtos e pedidos fictícios relativos a `hoje` (padrão: agora). */
export function gerarDadosDemo(hoje: Date = new Date()): DadosDemo {
  const rand = mulberry32(SEMENTE);
  const int = (min: number, max: number) => Math.floor(rand() * (max - min + 1)) + min;
  const base = startOfDay(hoje);

  const produtos: Produto[] = PRODUTOS.map(([id, nome, unidade, precoTabela, pesoKg]) => ({
    id,
    nome,
    unidade,
    precoTabela,
    pesoKg,
    custoUnitario: id === 'p12' ? null : round2(precoTabela * 0.68),
  }));

  const clientes: Cliente[] = [];
  const pedidos: Pedido[] = [];
  const perfilDe = (i: number): Perfil => {
    const r = i % 12;
    return r <= 8 ? 'ativo' : r === 9 ? 'recente' : r === 10 ? 'antigo' : 'prospect';
  };

  let i = 0;
  for (const [cidade, uf, lat, lng, quantidade] of CIDADES) {
    for (let k = 0; k < quantidade; k++, i++) {
      const nomeFantasia = `${PREFIXOS[i % 10]} ${NOMES[(7 * i) % 24]}`;
      const semPino = i % 8 === 7;
      clientes.push({
        id: `c${i + 1}`,
        razaoSocial: `${nomeFantasia} Comércio Ltda`,
        nomeFantasia,
        endereco: { cidade, uf },
        localizacao: semPino
          ? null
          : {
              lat: round5(lat + (rand() - 0.5) * 0.06),
              lng: round5(lng + (rand() - 0.5) * 0.06),
              fonte: 'manual',
              atualizadoEm: base.toISOString(),
            },
        bloqueado: false,
      });
    }
  }

  let seq = 0;
  clientes.forEach((cliente, idx) => {
    const perfil = perfilDe(idx);
    if (perfil === 'prospect') return;
    const ciclo = int(10, 35);
    const atras =
      perfil === 'ativo' ? int(0, ciclo + 5) : perfil === 'recente' ? int(190, 350) : int(380, 520);
    const limite = subMonths(base, 16);
    for (let idade = atras; addDays(base, -idade) >= limite; ) {
      const emissao = new Date(addDays(base, -idade));
      emissao.setHours(int(8, 18), 0, 0, 0);

      const qtdItens = int(2, 5);
      const escolhidos = new Set<number>();
      while (escolhidos.size < qtdItens) escolhidos.add(int(0, produtos.length - 1));
      const itens = [...escolhidos].map((p) => {
        const quantidade = int(1, 8);
        const produto = produtos[p];
        return { produtoId: produto.id, quantidade, precoUnitario: produto.precoTabela, subtotal: round2(produto.precoTabela * quantidade) };
      });

      let status: Pedido['status'];
      if (idade < 2) status = rand() < 1 / 3 ? 'orcamento' : 'pedido';
      else if (idade < 10) status = rand() < 0.5 ? 'pedido' : 'faturado';
      else status = 'faturado';
      if (rand() < 0.03) status = 'cancelado';

      pedidos.push({
        id: `ped${++seq}`,
        tipo: rand() < 0.03 ? 'bonificacao' : 'venda',
        status,
        clienteId: cliente.id,
        emissao: emissao.toISOString(),
        itens,
      });
      idade += Math.max(5, ciclo + int(-4, 6));
    }
  });

  return { empresa: EMPRESA_DEMO, config: structuredClone(LOGISTICA_DEMO), clientes, produtos, pedidos };
}
