// Contrato HTTP consumido pelo frontend (ver a API em api/).
import { http, type QueryParams } from "./client"
import type {
  Cliente,
  ConfigLogistica,
  ImpactoInclusao,
  ListParams,
  Paginated,
  PlanoRota,
  PlanoRotaResumo,
  PrevisaoRecompra,
} from "./types"

const q = (params: object) => params as QueryParams

export const clientesApi = {
  list: (params: ListParams) => http.get<Paginated<Cliente>>("/clientes", q(params)),
}

export type ConfigLogisticaResposta = ConfigLogistica & { servicoMapas: "ors" | "estimativa" }

export const logisticaApi = {
  config: () => http.get<ConfigLogisticaResposta>("/logistica/config"),
}

export const rotasApi = {
  candidatos: (dias: string[]) => http.get<PrevisaoRecompra[]>("/rotas/candidatos", { dias: dias.join(",") }),
  planos: () => http.get<PlanoRotaResumo[]>("/rotas/planos"),
  plano: (id: string) => http.get<PlanoRota>(`/rotas/planos/${id}`),
  criar: (data: { dias: string[]; nome?: string; estrategia?: ConfigLogistica["estrategia"] }) => http.post<PlanoRota>("/rotas/planos", data),
  atualizar: (id: string, data: Partial<Pick<PlanoRota, "nome" | "status" | "observacoes">>) => http.put<PlanoRota>(`/rotas/planos/${id}`, data),
  remover: (id: string) => http.delete(`/rotas/planos/${id}`),
  simular: (id: string, data: { clienteId: string; dia: string }) => http.post<ImpactoInclusao>(`/rotas/planos/${id}/simular`, data),
  incluir: (id: string, data: { clienteId: string; dia: string; mover?: boolean }) => http.post<PlanoRota>(`/rotas/planos/${id}/paradas`, data),
  atualizarParada: (id: string, clienteId: string, data: { fixado?: boolean; dia?: string }) =>
    http.patch<PlanoRota>(`/rotas/planos/${id}/paradas/${clienteId}`, data),
  removerParada: (id: string, clienteId: string) => http.delete<PlanoRota>(`/rotas/planos/${id}/paradas/${clienteId}`),
  replanejar: (id: string, dias?: string[]) => http.post<PlanoRota>(`/rotas/planos/${id}/replanejar`, dias ? { dias } : {}),
  restaurar: (id: string) => http.post<PlanoRota>(`/rotas/planos/${id}/restaurar-original`),
}
