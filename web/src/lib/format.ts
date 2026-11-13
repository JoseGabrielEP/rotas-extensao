import { format, formatDistanceToNow, parseISO } from "date-fns"
import { ptBR } from "date-fns/locale"

const currency = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" })
const compactCurrency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  notation: "compact",
  maximumFractionDigits: 1,
})
const number = new Intl.NumberFormat("pt-BR")
const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 })

export const formatMoney = (value: number | null | undefined) =>
  value == null ? "—" : currency.format(value)

export const formatMoneyCompact = (value: number | null | undefined) =>
  value == null ? "—" : compactCurrency.format(value)

export const formatNumber = (value: number | null | undefined) =>
  value == null ? "—" : number.format(value)

/** Recebe fração (0.25 = 25%). */
export const formatPercent = (value: number | null | undefined) =>
  value == null || Number.isNaN(value) ? "—" : percent.format(value)

const toDate = (value: string | Date) => (typeof value === "string" ? parseISO(value) : value)

export const formatDate = (value: string | Date | null | undefined, pattern = "dd/MM/yyyy") =>
  value ? format(toDate(value), pattern, { locale: ptBR }) : "—"

export const formatDateTime = (value: string | Date | null | undefined) =>
  formatDate(value, "dd/MM/yyyy HH:mm")

export const formatRelative = (value: string | Date | null | undefined) =>
  value ? formatDistanceToNow(toDate(value), { locale: ptBR, addSuffix: true }) : "—"

export const MESES = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
]

export const onlyDigits = (value: string) => value.replace(/\D/g, "")

export function maskCnpjCpf(value: string) {
  const d = onlyDigits(value).slice(0, 14)
  if (d.length <= 11) {
    return d
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d{1,2})$/, "$1-$2")
  }
  return d
    .replace(/(\d{2})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1.$2")
    .replace(/(\d{3})(\d)/, "$1/$2")
    .replace(/(\d{4})(\d{1,2})$/, "$1-$2")
}

export function maskPhone(value: string) {
  const d = onlyDigits(value).slice(0, 11)
  if (d.length <= 10) return d.replace(/(\d{2})(\d)/, "($1) $2").replace(/(\d{4})(\d)/, "$1-$2")
  return d.replace(/(\d{2})(\d)/, "($1) $2").replace(/(\d{5})(\d)/, "$1-$2")
}

export function maskCep(value: string) {
  return onlyDigits(value).slice(0, 8).replace(/(\d{5})(\d)/, "$1-$2")
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("")
}
