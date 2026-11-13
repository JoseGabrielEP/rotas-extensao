import { AlertTriangle, Plus } from "lucide-react"
import type { ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import type { PlanoRota } from "@/lib/api/types"
import { formatDate, formatMoney } from "@/lib/format"
import { ConfiancaBadge, corDoDia, kg, MOTIVO, Natureza, PontoCor, PrioridadeBadge, rotuloDia } from "./shared"

function Linha({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right font-medium tabular-nums">{children}</span>
    </div>
  )
}

export function ClienteSheet({
  plano,
  clienteId,
  onClose,
  onIncluir,
}: {
  plano: PlanoRota
  clienteId: string | null
  onClose: () => void
  onIncluir: (clienteId: string, clienteNome: string) => void
}) {
  const p = plano.candidatos.find((c) => c.clienteId === clienteId)
  const dia = plano.dias.find((d) => d.paradas.some((x) => x.clienteId === clienteId))
  const parada = dia?.paradas.find((x) => x.clienteId === clienteId)
  const fora = plano.naoAtribuidos.find((n) => n.clienteId === clienteId)

  return (
    <Sheet open={!!clienteId} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        {p && (
          <>
            <SheetHeader>
              <SheetTitle>{p.clienteNome}</SheetTitle>
              <SheetDescription>
                {p.cidade}
                {p.uf && ` - ${p.uf}`}
              </SheetDescription>
              <div className="flex flex-wrap gap-2 pt-1">
                <PrioridadeBadge p={p.prioridade} />
                <ConfiancaBadge c={p.confianca} />
              </div>
            </SheetHeader>

            <div className="space-y-5 px-4">
              <div className="rounded-lg border bg-muted/30 p-3 text-sm">
                {dia && parada ? (
                  <span className="flex items-center gap-2">
                    <PontoCor cor={corDoDia(dia.data)} />
                    <span className="capitalize">{rotuloDia(dia.data)}</span> · parada {parada.ordem}
                    {parada.chegadaEst && ` · chegada ~${parada.chegadaEst}`}
                    {parada.origem === "manual" && " · incluído por você"}
                  </span>
                ) : fora ? (
                  <span>
                    <strong>Não atribuído: {MOTIVO[fora.motivo].toLowerCase()}.</strong> {fora.detalhe}
                  </span>
                ) : (
                  <span>Fora deste planejamento.</span>
                )}
              </div>

              <section className="space-y-1">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Compras registradas</h3>
                  <Natureza tipo="historico" />
                </div>
                <Linha label="Última compra">{formatDate(p.ultimaCompraEm)}</Linha>
                <Linha label="Compras consideradas">{p.comprasConsideradas}</Linha>
                <Linha label="Intervalo mediano">{p.intervaloMedianoDias != null ? `${p.intervaloMedianoDias} dias` : "—"}</Linha>
              </section>

              <section className="space-y-1">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Previsão de recompra</h3>
                  <Natureza tipo="estimativa" />
                </div>
                <Linha label="Data provável">{formatDate(p.dataProvavel)}</Linha>
                <Linha label="Janela">{p.janela ? `${formatDate(p.janela.inicio, "dd/MM")} a ${formatDate(p.janela.fim, "dd/MM")}` : "—"}</Linha>
                <Linha label="Peso do pedido">{kg(p.pesoEstKg)}</Linha>
                <Linha label="Receita do pedido">{formatMoney(p.valorEst)}</Linha>
                <Linha label="Margem de contribuição">{formatMoney(p.margemEst)}</Linha>
              </section>

              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Por que foi sugerido</h3>
                <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                  {p.fatores.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </section>

              {p.alertas.length > 0 && (
                <section className="space-y-2">
                  {p.alertas.map((a) => (
                    <p key={a} className="flex gap-2 text-sm text-[color-mix(in_oklch,var(--warning),black_35%)] dark:text-warning">
                      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
                      {a}
                    </p>
                  ))}
                </section>
              )}

              <Separator />
              <p className="text-xs text-muted-foreground">
                Estimativas a partir do histórico de pedidos: não indicam estoque real nem confirmam pedido. Confirme o interesse com o cliente antes da viagem.
              </p>
            </div>

            <SheetFooter className="flex-row gap-2">
              {!dia && (
                <Button className="flex-1" onClick={() => onIncluir(p.clienteId, p.clienteNome)}>
                  <Plus />
                  Incluir na rota
                </Button>
              )}
            </SheetFooter>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}
