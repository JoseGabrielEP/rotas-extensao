import type { Paginated } from '@rotas-extensao/core';

/** Query string do Express (valores simples ou repetidos). */
export type Query = Record<string, string | string[] | undefined>;

export const str = (q: Query, k: string): string | undefined => {
  const v = q[k];
  const s = Array.isArray(v) ? v[0] : v;
  return s === '' ? undefined : s;
};

export const list = (q: Query, k: string): string[] => {
  const v = q[k];
  if (v === undefined || v === '') return [];
  return (Array.isArray(v) ? v : [v]).flatMap((x) => x.split(',')).filter(Boolean);
};

export const num = (q: Query, k: string, fallback: number, { min, max }: { min?: number; max?: number } = {}) => {
  const raw = str(q, k);
  const n = raw === undefined ? NaN : Number(raw);
  let v = Number.isFinite(n) ? n : fallback;
  if (min !== undefined) v = Math.max(min, v);
  if (max !== undefined) v = Math.min(max, v);
  return v;
};

export const normalizar = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

/** Busca textual sem acentos em qualquer um dos campos. */
export const matches = (termo: string | undefined, ...campos: (string | null | undefined)[]) =>
  !termo || campos.some((c) => c && normalizar(c).includes(normalizar(termo)));

export const MAX_PAGE_SIZE = 500;

export function paginate<T>(items: T[], q: Query): Paginated<T> {
  const page = num(q, 'page', 1, { min: 1 });
  const pageSize = num(q, 'pageSize', 20, { min: 1, max: MAX_PAGE_SIZE });
  return { items: items.slice((page - 1) * pageSize, page * pageSize), total: items.length, page, pageSize };
}

export const nowIso = () => new Date().toISOString();
