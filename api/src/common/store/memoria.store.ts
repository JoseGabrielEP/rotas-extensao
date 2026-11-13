import { randomUUID } from 'node:crypto';
import { gerarDadosDemo, type Cliente, type Pedido, type PlanoDoc, type Produto } from '@rotas-extensao/core';

const clone = <T>(v: T): T => structuredClone(v);

/** Coleção em memória; entrega e recebe cópias, como um banco de verdade. */
export class Repo<T extends { id: string }> {
  private readonly docs = new Map<string, T>();

  async list() {
    return [...this.docs.values()].map(clone);
  }
  async get(id: string) {
    const d = this.docs.get(id);
    return d ? clone(d) : null;
  }
  async create(data: Omit<T, 'id'> & { id?: string }) {
    const id = data.id ?? randomUUID();
    const doc = { ...clone(data), id } as T;
    this.docs.set(id, doc);
    return clone(doc);
  }
  async set(id: string, data: T) {
    const doc = { ...clone(data), id };
    this.docs.set(id, doc);
    return clone(doc);
  }
  async update(id: string, patch: Partial<Omit<T, 'id'>>) {
    const atual = this.docs.get(id);
    if (!atual) return null;
    const doc = { ...atual, ...clone(patch), id } as T;
    this.docs.set(id, doc);
    return clone(doc);
  }
  async delete(id: string) {
    return this.docs.delete(id);
  }

  /** Carga inicial síncrona (dados demo). */
  carregar(itens: T[]) {
    for (const i of itens) this.docs.set(i.id, clone(i));
  }
}

export const CONFIG_LOGISTICA = 'logistica';

/** Distâncias a partir de um ponto: destino → [metros, segundos, dia (epoch) da consulta]. */
export interface CacheOrigem {
  id: string;
  destinos: Record<string, [number, number, number]>;
}

/** Armazenamento único da API: tudo em memória, uma empresa demo fixa. Reiniciar a API apaga tudo. */
export class MemoriaStore {
  readonly clientes = new Repo<Cliente>();
  readonly pedidos = new Repo<Pedido>();
  readonly produtos = new Repo<Produto>();
  readonly planos = new Repo<PlanoDoc>();
  readonly geoCache = new Repo<CacheOrigem>();
  private readonly configs = new Map<string, unknown>();

  async getConfig<T>(chave: string): Promise<T | null> {
    const v = this.configs.get(chave);
    return v === undefined ? null : (clone(v) as T);
  }

  async saveConfig<T>(chave: string, valor: T): Promise<T> {
    this.configs.set(chave, clone(valor));
    return clone(valor);
  }

  /** Armazenamento já carregado com os dados fictícios do core. */
  static comDemo(hoje = new Date()): MemoriaStore {
    const dados = gerarDadosDemo(hoje);
    const store = new MemoriaStore();
    store.clientes.carregar(dados.clientes);
    store.produtos.carregar(dados.produtos);
    store.pedidos.carregar(dados.pedidos);
    store.configs.set(CONFIG_LOGISTICA, clone(dados.config));
    return store;
  }
}
