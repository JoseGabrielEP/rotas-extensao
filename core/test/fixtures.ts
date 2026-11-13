import type { Cliente, Pedido, Produto } from '../src/types';

let seq = 0;
const nextId = (p: string) => `${p}${++seq}`;

export const cliente = (patch: Partial<Cliente> = {}): Cliente => ({
  id: nextId('c'),
  razaoSocial: 'Cliente LTDA',
  nomeFantasia: 'Cliente',
  endereco: { cidade: 'Santa Maria', uf: 'RS' },
  localizacao: null,
  bloqueado: false,
  ...patch,
});

export const produto = (patch: Partial<Produto> = {}): Produto => ({
  id: nextId('p'),
  nome: 'Produto',
  unidade: 'Un',
  precoTabela: 100,
  pesoKg: null,
  custoUnitario: null,
  ...patch,
});

/** Pedido de venda simples com um item, já totalizado. */
export const pedido = (patch: Partial<Pedido> & { total?: number } = {}): Pedido => {
  const { total = 1000, ...resto } = patch;
  return {
    id: nextId('ped'),
    tipo: 'venda',
    status: 'faturado',
    clienteId: null,
    emissao: new Date().toISOString(),
    itens: [{ produtoId: 'p0', quantidade: 1, precoUnitario: total, subtotal: total }],
    ...resto,
  };
};
