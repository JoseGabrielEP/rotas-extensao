import type { EstrategiaRota } from "@/lib/api/types"

export const ESTRATEGIAS: Record<EstrategiaRota, { label: string; descricao: string }> = {
  logistica: { label: "Logística", descricao: "Menos quilômetros: só faz desvios para clientes de alta prioridade." },
  equilibrada: { label: "Equilibrada", descricao: "Pondera a prioridade de recompra e a margem estimada contra o custo da viagem." },
  rentabilidade: { label: "Rentabilidade", descricao: "Inclui o cliente quando a margem estimada supera o custo adicional da viagem." },
}
