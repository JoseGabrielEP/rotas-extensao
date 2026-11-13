import { addDays, format, getDay, parseISO, startOfWeek } from "date-fns"
import { ptBR } from "date-fns/locale"
import { ToneBadge } from "@/components/common/status-badge"
import type { ConfiancaPrevisao, ImpactoInclusao, MotivoNaoAtribuido, PrioridadeCandidato } from "@/lib/api/types"

/** Uma cor por dia da semana (dom..sáb), estável entre telas e no mapa. */
const CORES_SEMANA = ["#64748b", "#2563eb", "#16a34a", "#ea580c", "#9333ea", "#0891b2", "#db2777"]
export const corDoDia = (dia: string) => CORES_SEMANA[getDay(parseISO(dia))]
export const COR_FABRICA = "#0f172a"
export const COR_NAO_ATRIBUIDO = "#94a3b8"

export const rotuloDia = (dia: string) => format(parseISO(dia), "EEE dd/MM", { locale: ptBR })
export const rotuloDiaLongo = (dia: string) => {
  const s = format(parseISO(dia), "EEEE, dd 'de' MMMM", { locale: ptBR })
  return s[0].toUpperCase() + s.slice(1)
}

export const segundaDe = (d: Date) => startOfWeek(d, { weekStartsOn: 1 })
export const diasDaSemana = (segunda: Date) => Array.from({ length: 7 }, (_, i) => format(addDays(segunda, i), "yyyy-MM-dd"))

export const km = (m: number) => `${(m / 1000).toLocaleString("pt-BR", { maximumFractionDigits: m < 10_000 ? 1 : 0 })} km`
export const duracao = (s: number) => {
  const min = Math.round(s / 60)
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}`
}
export const kg = (v: number | null | undefined) => (v == null ? "—" : `${v.toLocaleString("pt-BR", { maximumFractionDigits: 0 })} kg`)

const sinal = (v: number) => (v > 0 ? "+" : v < 0 ? "−" : "")
export const deltaKm = (m: number) => `${sinal(m)}${km(Math.abs(m))}`
export const deltaDuracao = (s: number) => `${sinal(s)}${duracao(Math.abs(s))}`

export const PRIORIDADE: Record<PrioridadeCandidato, { label: string; tone: "danger" | "warning" | "neutral" }> = {
  alta: { label: "Alta", tone: "danger" },
  intermediaria: { label: "Intermediária", tone: "warning" },
  baixa: { label: "Baixa", tone: "neutral" },
}

export const CONFIANCA: Record<ConfiancaPrevisao, { label: string; tone: "success" | "info" | "warning" | "neutral" }> = {
  alta: { label: "Confiança alta", tone: "success" },
  media: { label: "Confiança média", tone: "info" },
  baixa: { label: "Confiança baixa", tone: "warning" },
  insuficiente: { label: "Dados insuficientes", tone: "neutral" },
}

export const MOTIVO: Record<MotivoNaoAtribuido, string> = {
  capacidade: "Sem capacidade",
  duracao_maxima: "Excede a jornada",
  fora_da_janela: "Fora da janela",
  desvio_alto: "Desvio não compensa",
  sem_localizacao: "Sem localização",
  confianca_insuficiente: "Previsão insuficiente",
  limite_candidatos: "Limite de sugestões",
  removido_manual: "Removido por você",
  dia_removido: "Dia removido",
}

export const VEREDITO: Record<ImpactoInclusao["veredito"], { label: string; tone: "success" | "neutral" | "danger" }> = {
  melhora: { label: "Melhora a viabilidade", tone: "success" },
  neutro_inconclusivo: { label: "Neutro ou inconclusivo", tone: "neutral" },
  piora: { label: "Reduz a viabilidade", tone: "danger" },
}

export const PrioridadeBadge = ({ p }: { p: PrioridadeCandidato }) => <ToneBadge tone={PRIORIDADE[p].tone}>{PRIORIDADE[p].label}</ToneBadge>
export const ConfiancaBadge = ({ c }: { c: ConfiancaPrevisao }) => <ToneBadge tone={CONFIANCA[c].tone}>{CONFIANCA[c].label}</ToneBadge>

/** Selo que distingue a natureza da informação (requisito: previsão × histórico × confirmado). */
export function Natureza({ tipo }: { tipo: "estimativa" | "historico" | "cadastro" }) {
  const m = {
    estimativa: { label: "Estimativa", tone: "warning" as const },
    historico: { label: "Histórico", tone: "info" as const },
    cadastro: { label: "Cadastro", tone: "neutral" as const },
  }[tipo]
  return <ToneBadge tone={m.tone} className="text-[10px] uppercase tracking-wide">{m.label}</ToneBadge>
}

export function PontoCor({ cor, className }: { cor: string; className?: string }) {
  return <span className={`inline-block size-2.5 shrink-0 rounded-full ${className ?? ""}`} style={{ background: cor }} />
}
