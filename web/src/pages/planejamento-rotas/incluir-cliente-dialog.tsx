import { useMutation } from "@tanstack/react-query"
import { ArrowRightLeft, Loader2, Scale } from "lucide-react"
import { useState } from "react"
import { ClienteCombobox } from "@/components/common/cliente-combobox"
import { ToneBadge } from "@/components/common/status-badge"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ApiError } from "@/lib/api/client"
import { rotasApi } from "@/lib/api/services"
import type { ImpactoInclusao, MetricasRota, PlanoRota } from "@/lib/api/types"
import { formatMoney } from "@/lib/format"
import { cn } from "@/lib/utils"
import { deltaDuracao, deltaKm, duracao, kg, km, rotuloDia, VEREDITO } from "./shared"

export function IncluirClienteDialog({
  plano,
  inicial,
  onClose,
  onAplicado,
}: {
  plano: PlanoRota
  inicial?: { clienteId?: string; clienteNome?: string; dia?: string }
  onClose: () => void
  onAplicado: (p: PlanoRota) => void
}) {
  const [cliente, setCliente] = useState<{ id: string; nome: string } | null>(
    inicial?.clienteId ? { id: inicial.clienteId, nome: inicial.clienteNome ?? "" } : null,
  )
  const [dia, setDia] = useState(inicial?.dia ?? plano.diasSelecionados[0])
  const [impacto, setImpacto] = useState<ImpactoInclusao | null>(null)

  const simular = useMutation({
    mutationFn: () => rotasApi.simular(plano.id, { clienteId: cliente!.id, dia }),
    onSuccess: setImpacto,
    // O erro aparece no próprio diálogo (com o atalho para posicionar o pino), sem toast.
    onError: () => {},
  })
  const aplicar = useMutation({
    mutationFn: () => rotasApi.incluir(plano.id, { clienteId: cliente!.id, dia, mover: !!impacto?.jaAtribuidoEm }),
    onSuccess: onAplicado,
  })
  const erro = simular.error instanceof ApiError ? simular.error : null
  const reset = () => {
    setImpacto(null)
    simular.reset()
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Incluir cliente na rota</DialogTitle>
          <DialogDescription>
            Compare a viagem sem e com o cliente antes de decidir. Incluir na rota não confirma pedido nem entrega.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 sm:grid-cols-[1fr_200px]">
          <Field>
            <FieldLabel>Cliente</FieldLabel>
            <ClienteCombobox
              value={cliente?.id ?? null}
              label={cliente?.nome}
              onChange={(c) => {
                setCliente(c ? { id: c.id, nome: c.nomeFantasia || c.razaoSocial } : null)
                reset()
              }}
            />
          </Field>
          <Field>
            <FieldLabel>Dia</FieldLabel>
            <Select
              value={dia}
              onValueChange={(v) => {
                setDia(v)
                reset()
              }}
            >
              <SelectTrigger className="capitalize">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {plano.diasSelecionados.map((d) => (
                  <SelectItem key={d} value={d} className="capitalize">
                    {rotuloDia(d)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>

        {erro && (
          <Alert variant="destructive">
            <AlertTitle>Não foi possível simular</AlertTitle>
            <AlertDescription>
              {erro.message}
              {/localização/.test(erro.message) && (
                <> Na demonstração, alguns clientes ficam sem pino de propósito.</>
              )}
            </AlertDescription>
          </Alert>
        )}

        {impacto && <ImpactoComparacao impacto={impacto} />}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          {!impacto ? (
            <Button onClick={() => simular.mutate()} disabled={!cliente || simular.isPending}>
              {simular.isPending ? <Loader2 className="animate-spin" /> : <Scale />}
              Simular impacto
            </Button>
          ) : (
            <Button onClick={() => aplicar.mutate()} disabled={aplicar.isPending}>
              {aplicar.isPending ? <Loader2 className="animate-spin" /> : impacto.jaAtribuidoEm ? <ArrowRightLeft /> : null}
              {impacto.jaAtribuidoEm ? `Mover de ${rotuloDia(impacto.jaAtribuidoEm)} para cá` : "Incluir na rota"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const LINHAS: { label: string; valor: (m: MetricasRota) => string; delta: (i: ImpactoInclusao) => string }[] = [
  { label: "Paradas", valor: (m) => String(m.paradas), delta: () => "+1" },
  { label: "Distância", valor: (m) => km(m.distanciaM), delta: (i) => deltaKm(i.delta.distanciaM) },
  { label: "Jornada", valor: (m) => duracao(m.duracaoS), delta: (i) => deltaDuracao(i.delta.duracaoS) },
  { label: "Carga", valor: (m) => kg(m.pesoKg), delta: (i) => `+${kg(i.delta.pesoKg)}` },
  { label: "Custo da viagem", valor: (m) => formatMoney(m.custo), delta: (i) => (i.delta.custo == null ? "—" : `+${formatMoney(i.delta.custo)}`) },
  { label: "Margem estimada", valor: (m) => formatMoney(m.margem), delta: (i) => (i.delta.margem == null ? "—" : `+${formatMoney(i.delta.margem)}`) },
  { label: "Resultado estimado", valor: (m) => formatMoney(m.resultado), delta: (i) => formatMoney(i.delta.resultado) },
]

export function ImpactoComparacao({ impacto }: { impacto: ImpactoInclusao }) {
  const v = VEREDITO[impacto.veredito]
  return (
    <div className="space-y-3">
      {impacto.jaAtribuidoEm && (
        <Alert>
          <ArrowRightLeft />
          <AlertTitle>Cliente já planejado em {rotuloDia(impacto.jaAtribuidoEm)}</AlertTitle>
          <AlertDescription>Cada cliente entra em um só dia da semana. Confirmar o move de lá para este dia.</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <ToneBadge tone={v.tone} className="text-sm">
          {v.label}
        </ToneBadge>
        <span className="text-xs text-muted-foreground">
          {impacto.base === "economica" ? "Avaliação econômica (margem − custo adicional)" : "Avaliação logística (sem margem ou custos para avaliar o resultado)"}
        </span>
      </div>
      <div className="overflow-hidden rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-left font-medium" />
              <th className="px-3 py-2 text-right font-medium">A · rota atual</th>
              <th className="px-3 py-2 text-right font-medium">B · com o cliente</th>
              <th className="px-3 py-2 text-right font-medium">Diferença</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {LINHAS.map((l) => (
              <tr key={l.label} className="border-t">
                <td className="px-3 py-1.5 text-muted-foreground">{l.label}</td>
                <td className="px-3 py-1.5 text-right">{l.valor(impacto.cenarioA.metricas)}</td>
                <td className="px-3 py-1.5 text-right">{l.valor(impacto.cenarioB.metricas)}</td>
                <td
                  className={cn(
                    "px-3 py-1.5 text-right font-medium",
                    l.label === "Resultado estimado" && impacto.delta.resultado != null && (impacto.delta.resultado >= 0 ? "text-success" : "text-destructive"),
                  )}
                >
                  {l.delta(impacto)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        {impacto.explicacao.map((e) => (
          <li key={e}>{e}</li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        Nova sequência: {impacto.cenarioB.paradas.map((p, i) => `${i + 1}. ${p.clienteNome}`).join(" → ")}
      </p>
    </div>
  )
}
