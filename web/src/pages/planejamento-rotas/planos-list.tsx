import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { ColumnDef } from "@tanstack/react-table"
import { addWeeks } from "date-fns"
import { Loader2, Plus, Route, Settings } from "lucide-react"
import { useState } from "react"
import { useNavigate } from "react-router-dom"
import { DataTable } from "@/components/common/data-table"
import { ErrorState } from "@/components/common/misc"
import { PageHeader } from "@/components/common/page-header"
import { ToneBadge } from "@/components/common/status-badge"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { logisticaApi, rotasApi } from "@/lib/api/services"
import type { EstrategiaRota, PlanoRotaResumo } from "@/lib/api/types"
import { formatDate, formatMoney } from "@/lib/format"
import { ESTRATEGIAS } from "./estrategias"
import { SemanaSeletor } from "./semana-seletor"
import { corDoDia, duracao, km, PontoCor, rotuloDia, segundaDe } from "./shared"

const colunas: ColumnDef<PlanoRotaResumo>[] = [
  { accessorKey: "nome", header: "Planejamento", cell: ({ row }) => <span className="font-medium">{row.original.nome}</span> },
  {
    id: "dias",
    header: "Dias",
    cell: ({ row }) => (
      <div className="flex flex-wrap gap-2">
        {row.original.diasSelecionados.map((d) => (
          <span key={d} className="inline-flex items-center gap-1 text-xs capitalize">
            <PontoCor cor={corDoDia(d)} />
            {rotuloDia(d)}
          </span>
        ))}
      </div>
    ),
  },
  { id: "paradas", header: "Paradas", meta: { align: "right" }, cell: ({ row }) => row.original.totais.paradas },
  { id: "distancia", header: "Distância", meta: { align: "right" }, cell: ({ row }) => km(row.original.totais.distanciaM) },
  { id: "duracao", header: "Jornada", meta: { align: "right" }, cell: ({ row }) => duracao(row.original.totais.duracaoS) },
  { id: "resultado", header: "Resultado est.", meta: { align: "right" }, cell: ({ row }) => formatMoney(row.original.totais.resultado) },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => (row.original.status === "salvo" ? <ToneBadge tone="success">Salvo</ToneBadge> : <ToneBadge tone="neutral">Rascunho</ToneBadge>),
  },
  { accessorKey: "atualizadoEm", header: "Atualizado", cell: ({ row }) => formatDate(row.original.atualizadoEm, "dd/MM HH:mm") },
]

export function PlanosRotaPage() {
  const navigate = useNavigate()
  const [novo, setNovo] = useState(false)
  const planos = useQuery({ queryKey: ["rotas", "planos"], queryFn: rotasApi.planos })
  const config = useQuery({ queryKey: ["logistica"], queryFn: logisticaApi.config })
  const semFabrica = config.data && (config.data.fabrica.lat == null || config.data.fabrica.lng == null)

  const header = (
    <PageHeader
      title="Planejamento de rotas"
      description="Viagens sugeridas a partir da previsão de recompra dos clientes. São estimativas para apoiar o contato comercial: nenhum pedido ou entrega é confirmado automaticamente."
      actions={
        <Button onClick={() => setNovo(true)} disabled={!!semFabrica}>
          <Plus />
          Novo planejamento
        </Button>
      }
    />
  )

  return (
    <>
      {header}
      {semFabrica && (
        <Alert>
          <Settings />
          <AlertTitle>Configure a fábrica</AlertTitle>
          <AlertDescription>
            As rotas partem da localização da fábrica.{" "}
            Defina a fábrica via <code className="font-mono text-xs">PUT /api/logistica/config</code>.
          </AlertDescription>
        </Alert>
      )}
      {planos.isError ? (
        <ErrorState error={planos.error} onRetry={() => planos.refetch()} />
      ) : (
        <DataTable
          columns={colunas}
          data={planos.data}
          loading={planos.isLoading}
          onRowClick={(p) => navigate(`/planejamento-rotas/${p.id}`)}
          empty={
            <div className="flex flex-col items-center gap-2">
              <Route className="size-6" />
              Nenhum planejamento ainda. Escolha os dias da semana para receber uma sugestão de rotas.
            </div>
          }
        />
      )}
      {novo && config.data && <NovoPlanoDialog estrategiaPadrao={config.data.estrategia} onClose={() => setNovo(false)} />}
    </>
  )
}

function NovoPlanoDialog({ estrategiaPadrao, onClose }: { estrategiaPadrao: EstrategiaRota; onClose: () => void }) {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [segunda, setSegunda] = useState(() => segundaDe(addWeeks(new Date(), 1)))
  const [dias, setDias] = useState<string[]>([])
  const [estrategia, setEstrategia] = useState(estrategiaPadrao)
  const criar = useMutation({
    mutationFn: () => rotasApi.criar({ dias, estrategia }),
    onSuccess: (p) => {
      qc.invalidateQueries({ queryKey: ["rotas", "planos"] })
      navigate(`/planejamento-rotas/${p.id}`)
    },
  })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Novo planejamento</DialogTitle>
          <DialogDescription>
            Selecione os dias com viagem. Os clientes são distribuídos entre eles de uma vez, sem repetir cliente na semana.
          </DialogDescription>
        </DialogHeader>
        <SemanaSeletor
          segunda={segunda}
          onSegunda={(d) => {
            setSegunda(d)
            setDias([])
          }}
          dias={dias}
          onDias={setDias}
        />
        <Field>
          <FieldLabel>Estratégia</FieldLabel>
          <Select value={estrategia} onValueChange={(v) => setEstrategia(v as EstrategiaRota)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(ESTRATEGIAS).map(([k, e]) => (
                <SelectItem key={k} value={k}>
                  {e.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldDescription>{ESTRATEGIAS[estrategia].descricao}</FieldDescription>
        </Field>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={() => criar.mutate()} disabled={!dias.length || criar.isPending}>
            {criar.isPending && <Loader2 className="animate-spin" />}
            Planejar {dias.length > 0 && `${dias.length} ${dias.length === 1 ? "dia" : "dias"}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
