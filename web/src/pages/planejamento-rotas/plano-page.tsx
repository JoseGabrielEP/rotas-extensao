import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { ColumnDef } from "@tanstack/react-table"
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  Loader2,
  Lock,
  MoreHorizontal,
  Package,
  Plus,
  RefreshCw,
  RotateCcw,
  Route,
  Trash2,
  Wallet,
} from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import { Link, useNavigate, useParams } from "react-router-dom"
import { toast } from "sonner"
import { DataTable } from "@/components/common/data-table"
import { ConfirmDialog, ErrorState, SectionCard, StatCard } from "@/components/common/misc"
import { PageHeader } from "@/components/common/page-header"
import { ToneBadge } from "@/components/common/status-badge"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { rotasApi } from "@/lib/api/services"
import type { DiaPlano, NaoAtribuido, ParadaRota, PlanoRota, PrevisaoRecompra } from "@/lib/api/types"
import { formatDate, formatDateTime, formatMoney } from "@/lib/format"
import { ClienteSheet } from "./cliente-sheet"
import { IncluirClienteDialog } from "./incluir-cliente-dialog"
import { MapaRota } from "./mapa-rota"
import { SemanaSeletor } from "./semana-seletor"
import { ConfiancaBadge, corDoDia, duracao, kg, km, MOTIVO, PontoCor, PrioridadeBadge, rotuloDia, rotuloDiaLongo } from "./shared"

type Inclusao = { clienteId?: string; clienteNome?: string; dia?: string }

const ACAO: Record<PlanoRota["alteracoes"][number]["acao"], string> = {
  incluir: "Incluiu",
  mover: "Moveu",
  remover: "Removeu",
  fixar: "Fixou",
  desafixar: "Desafixou",
  replanejar: "Replanejou",
  restaurar: "Restaurou a sugestão original",
}

export function PlanoRotaPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const chave = ["rotas", "planos", id]
  const { data: plano, isLoading, error, refetch } = useQuery({ queryKey: chave, queryFn: () => rotasApi.plano(id!) })
  const [diaAtivo, setDiaAtivo] = useState<string>("todos")
  const [clienteSel, setClienteSel] = useState<string | null>(null)
  const [inclusao, setInclusao] = useState<Inclusao | null>(null)
  const [confirmar, setConfirmar] = useState<"restaurar" | "excluir" | null>(null)
  const [dias, setDias] = useState<string[]>([])
  const diasPlano = plano?.diasSelecionados.join()
  useEffect(() => {
    if (plano) setDias(plano.diasSelecionados)
    // Ressincroniza só quando a seleção salva muda.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diasPlano])

  const aplicar = (p: PlanoRota) => {
    qc.setQueryData(chave, p)
    qc.invalidateQueries({ queryKey: ["rotas", "planos"], exact: true })
    if (diaAtivo !== "todos" && !p.diasSelecionados.includes(diaAtivo)) setDiaAtivo("todos")
  }
  const acao = useMutation({
    mutationFn: (f: () => Promise<PlanoRota>) => f(),
    onSuccess: aplicar,
  })
  const excluir = useMutation({
    mutationFn: () => rotasApi.remover(id!),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["rotas", "planos"] })
      navigate("/planejamento-rotas")
    },
  })

  if (isLoading) return <Skeleton className="h-[640px]" />
  if (error || !plano) return <ErrorState error={error} onRetry={() => refetch()} />

  const t = plano.totais
  const capacidade = plano.parametros.config.veiculo.capacidadeKg
  const diasMudaram = dias.join() !== plano.diasSelecionados.join()
  const executar = (f: () => Promise<PlanoRota>, msg?: string) => acao.mutate(f, { onSuccess: () => msg && toast.success(msg) })
  const handlers: AcoesParada = {
    abrir: setClienteSel,
    fixar: (p) => executar(() => rotasApi.atualizarParada(plano.id, p.clienteId, { fixado: !p.fixado })),
    mover: (p, dia) => executar(() => rotasApi.atualizarParada(plano.id, p.clienteId, { dia }), `${p.clienteNome} movido para ${rotuloDia(dia)}`),
    remover: (p) => executar(() => rotasApi.removerParada(plano.id, p.clienteId), `${p.clienteNome} removido da rota`),
    incluir: (dia) => setInclusao({ dia }),
  }

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            <Button variant="ghost" size="icon-sm" asChild aria-label="Voltar">
              <Link to="/planejamento-rotas">
                <ArrowLeft />
              </Link>
            </Button>
            {plano.nome}
            {plano.status === "salvo" ? <ToneBadge tone="success">Salvo</ToneBadge> : <ToneBadge tone="neutral">Rascunho</ToneBadge>}
          </span>
        }
        description={`Sugestão gerada em ${formatDateTime(plano.parametros.geradoEm)} · distâncias ${plano.fonteDistancias === "ors" ? "pelas estradas (openrouteservice)" : "estimadas em linha reta"}`}
        actions={
          <>
            {acao.isPending && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
            <Button variant="outline" onClick={() => setInclusao({})}>
              <Plus />
              Incluir cliente
            </Button>
            {plano.status === "rascunho" ? (
              <Button onClick={() => executar(() => rotasApi.atualizar(plano.id, { status: "salvo" }), "Planejamento salvo")}>
                <CheckCircle2 />
                Salvar planejamento
              </Button>
            ) : (
              <Button variant="outline" onClick={() => executar(() => rotasApi.atualizar(plano.id, { status: "rascunho" }))}>
                Voltar para rascunho
              </Button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="Mais ações">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setConfirmar("restaurar")}>
                  <RotateCcw />
                  Restaurar sugestão original
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onClick={() => setConfirmar("excluir")}>
                  <Trash2 />
                  Excluir planejamento
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      {plano.alertas.length > 0 && (
        <Alert>
          <AlertTriangle />
          <AlertTitle>Pontos de atenção</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">
              {plano.alertas.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      <SectionCard
        title="Dias com viagem"
        description="Os clientes são distribuídos entre os dias de uma vez. Paradas fixadas e remoções manuais são preservadas ao replanejar."
        actions={
          <Button
            variant={diasMudaram ? "default" : "outline"}
            disabled={!dias.length || acao.isPending}
            onClick={() => executar(() => rotasApi.replanejar(plano.id, diasMudaram ? dias : undefined), "Rotas recalculadas")}
          >
            <RefreshCw />
            {diasMudaram ? "Replanejar com estes dias" : "Replanejar"}
          </Button>
        }
      >
        <SemanaSeletor segunda={new Date(`${plano.semanaInicio}T12:00:00`)} dias={dias} onDias={setDias} />
      </SectionCard>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Paradas" icon={Route} value={t.paradas} hint={`${plano.dias.filter((d) => d.paradas.length).length} de ${plano.dias.length} dias com viagem`} />
        <StatCard label="Distância e jornada" icon={Clock} value={km(t.distanciaM)} hint={`${duracao(t.duracaoS)} somando deslocamento e paradas`} />
        <StatCard
          label="Carga estimada"
          icon={Package}
          value={kg(t.pesoKg)}
          hint={t.pesoDesconhecido ? `${t.pesoDesconhecido} parada(s) sem peso conhecido` : capacidade ? `Ocupação média de ${t.ocupacaoPercent ?? 0}%` : "Capacidade não configurada"}
        />
        <StatCard
          label="Resultado estimado"
          icon={Wallet}
          value={t.resultado != null ? formatMoney(t.resultado) : "—"}
          hint={
            t.custo == null ? "Custos da viagem não configurados" : t.margem == null ? `Custo ${formatMoney(t.custo)} · margem incompleta` : `Margem ${formatMoney(t.margem)} − custo ${formatMoney(t.custo)}`
          }
        />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-5">
        <div className="space-y-2 lg:col-span-3">
          <MapaRota plano={plano} diaAtivo={diaAtivo === "todos" ? null : diaAtivo} onCliente={setClienteSel} className="h-[420px] lg:h-[560px]" />
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <PontoCor cor="#0f172a" /> Fábrica
            </span>
            {plano.dias.map((d) => (
              <span key={d.data} className="flex items-center gap-1.5 capitalize">
                <PontoCor cor={corDoDia(d.data)} /> {rotuloDia(d.data)}
              </span>
            ))}
            <span className="flex items-center gap-1.5">
              <PontoCor cor="#94a3b8" /> Não atribuído
            </span>
            {plano.fonteDistancias !== "ors" && <span>Linhas tracejadas: trajeto aproximado.</span>}
          </p>
        </div>

        <Tabs value={diaAtivo} onValueChange={setDiaAtivo} className="lg:col-span-2">
          <TabsList className="w-full flex-wrap justify-start">
            <TabsTrigger value="todos">Semana</TabsTrigger>
            {plano.dias.map((d) => (
              <TabsTrigger key={d.data} value={d.data} className="gap-1.5 capitalize">
                <PontoCor cor={corDoDia(d.data)} />
                {rotuloDia(d.data).split(" ")[0]} · {d.paradas.length}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="todos" className="space-y-2">
            {plano.dias.map((d) => (
              <button key={d.data} type="button" className="w-full rounded-lg border bg-card p-3 text-left hover:bg-muted/50" onClick={() => setDiaAtivo(d.data)}>
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 font-medium">
                    <PontoCor cor={corDoDia(d.data)} />
                    {rotuloDiaLongo(d.data)}
                  </span>
                  <span className="text-sm text-muted-foreground">{d.paradas.length} paradas</span>
                </div>
                <ResumoDia dia={d} capacidade={capacidade} />
              </button>
            ))}
          </TabsContent>
          {plano.dias.map((d) => (
            <TabsContent key={d.data} value={d.data}>
              <DiaPainel dia={d} plano={plano} acoes={handlers} />
            </TabsContent>
          ))}
        </Tabs>
      </div>

      <Tabs defaultValue="oportunidades">
        <TabsList variant="line">
          <TabsTrigger value="oportunidades">Oportunidades de contato</TabsTrigger>
          <TabsTrigger value="nao-atribuidos">Não atribuídos ({plano.naoAtribuidos.length})</TabsTrigger>
          <TabsTrigger value="historico">Alterações ({plano.alteracoes.length})</TabsTrigger>
        </TabsList>
        <TabsContent value="oportunidades">
          <Oportunidades plano={plano} onAbrir={setClienteSel} onIncluir={(c) => setInclusao({ clienteId: c.clienteId, clienteNome: c.clienteNome })} />
        </TabsContent>
        <TabsContent value="nao-atribuidos">
          <NaoAtribuidos plano={plano} onAbrir={setClienteSel} onIncluir={(n) => setInclusao({ clienteId: n.clienteId, clienteNome: n.clienteNome })} />
        </TabsContent>
        <TabsContent value="historico">
          <Historico plano={plano} />
        </TabsContent>
      </Tabs>

      <ClienteSheet
        plano={plano}
        clienteId={clienteSel}
        onClose={() => setClienteSel(null)}
        onIncluir={(clienteId, clienteNome) => {
          setClienteSel(null)
          setInclusao({ clienteId, clienteNome })
        }}
      />
      {inclusao && (
        <IncluirClienteDialog
          plano={plano}
          inicial={inclusao}
          onClose={() => setInclusao(null)}
          onAplicado={(p) => {
            aplicar(p)
            setInclusao(null)
            toast.success("Rota atualizada")
          }}
        />
      )}
      <ConfirmDialog
        open={confirmar === "restaurar"}
        onOpenChange={(o) => !o && setConfirmar(null)}
        title="Restaurar a sugestão original?"
        description="As rotas voltam à primeira sugestão deste planejamento. As alterações continuam registradas no histórico."
        confirmLabel="Restaurar"
        onConfirm={() => acao.mutateAsync(() => rotasApi.restaurar(plano.id))}
      />
      <ConfirmDialog
        open={confirmar === "excluir"}
        onOpenChange={(o) => !o && setConfirmar(null)}
        title="Excluir planejamento?"
        description="Esta ação não pode ser desfeita."
        confirmLabel="Excluir"
        destructive
        onConfirm={() => excluir.mutateAsync()}
      />
    </>
  )
}

function ResumoDia({ dia, capacidade }: { dia: DiaPlano; capacidade: number | null }) {
  const m = dia.metricas
  if (!m.paradas) return <p className="mt-1 text-sm text-muted-foreground">Sem viagem sugerida.</p>
  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground tabular-nums">
        <span>{km(m.distanciaM)}</span>
        <span>{duracao(m.duracaoS)}</span>
        <span>{kg(m.pesoKg)}</span>
        {m.resultado != null && <span className={m.resultado >= 0 ? "text-success" : "text-destructive"}>{formatMoney(m.resultado)}</span>}
      </div>
      {capacidade != null && <Progress value={Math.min(100, m.ocupacaoPercent ?? 0)} className="h-1.5" />}
      <div className="flex flex-wrap gap-1">
        {m.excedeCapacidade && <ToneBadge tone="danger">Excede a capacidade</ToneBadge>}
        {m.excedeDuracao && <ToneBadge tone="danger">Excede a jornada</ToneBadge>}
      </div>
    </div>
  )
}

interface AcoesParada {
  abrir: (clienteId: string) => void
  fixar: (p: ParadaRota) => void
  mover: (p: ParadaRota, dia: string) => void
  remover: (p: ParadaRota) => void
  incluir: (dia: string) => void
}

function DiaPainel({ dia, plano, acoes }: { dia: DiaPlano; plano: PlanoRota; acoes: AcoesParada }) {
  const cor = corDoDia(dia.data)
  const m = dia.metricas
  return (
    <div className="space-y-3">
      <div className="rounded-lg border bg-card p-3">
        <p className="font-medium">{rotuloDiaLongo(dia.data)}</p>
        <ResumoDia dia={dia} capacidade={plano.parametros.config.veiculo.capacidadeKg} />
        {m.paradas > 0 && (
          <p className="mt-2 text-xs text-muted-foreground">
            Custo {formatMoney(m.custo)} · margem {formatMoney(m.margem)} · saída {plano.parametros.config.veiculo.horaSaida}
            {plano.parametros.config.destinoFinal === "fabrica" ? " · retorno à fábrica" : " · termina no último cliente"}
          </p>
        )}
      </div>
      {dia.paradas.length === 0 ? (
        <div className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          Nenhuma parada sugerida para este dia.
          <div className="mt-3">
            <Button size="sm" variant="outline" onClick={() => acoes.incluir(dia.data)}>
              <Plus />
              Incluir cliente
            </Button>
          </div>
        </div>
      ) : (
        <ol className="divide-y rounded-lg border bg-card">
          {dia.paradas.map((p) => (
            <li key={p.clienteId} className="flex items-center gap-3 px-3 py-2">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white" style={{ background: cor }}>
                {p.ordem}
              </span>
              <button type="button" className="min-w-0 flex-1 text-left" onClick={() => acoes.abrir(p.clienteId)}>
                <span className="flex items-center gap-1.5 truncate text-sm font-medium">
                  {p.fixado && <Lock className="size-3.5 shrink-0 text-muted-foreground" aria-label="Fixada" />}
                  <span className="truncate">{p.clienteNome}</span>
                  {p.origem === "manual" && <ToneBadge tone="primary">Manual</ToneBadge>}
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {p.chegadaEst && `~${p.chegadaEst} · `}+{km(p.distanciaAnteriorM)} · {kg(p.pesoEstKg)}
                </span>
              </button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" aria-label="Ações da parada">
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => acoes.abrir(p.clienteId)}>Ver previsão</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => acoes.fixar(p)}>{p.fixado ? "Desafixar (o replanejamento pode mover)" : "Fixar neste dia"}</DropdownMenuItem>
                  {plano.diasSelecionados.length > 1 && (
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger>Mover para</DropdownMenuSubTrigger>
                      <DropdownMenuSubContent>
                        {plano.diasSelecionados
                          .filter((d) => d !== dia.data)
                          .map((d) => (
                            <DropdownMenuItem key={d} className="capitalize" onClick={() => acoes.mover(p, d)}>
                              <PontoCor cor={corDoDia(d)} />
                              {rotuloDia(d)}
                            </DropdownMenuItem>
                          ))}
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={() => acoes.remover(p)}>
                    Remover da rota
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

function situacaoNoPlano(plano: PlanoRota, clienteId: string) {
  const dia = plano.dias.find((d) => d.paradas.some((p) => p.clienteId === clienteId))
  if (dia) return { dia: dia.data }
  const n = plano.naoAtribuidos.find((x) => x.clienteId === clienteId)
  return n ? { motivo: n.motivo } : {}
}

function Oportunidades({ plano, onAbrir, onIncluir }: { plano: PlanoRota; onAbrir: (id: string) => void; onIncluir: (c: PrevisaoRecompra) => void }) {
  const [todas, setTodas] = useState(false)
  const dados = useMemo(() => (todas ? plano.candidatos : plano.candidatos.filter((c) => c.prioridade !== "baixa")), [plano.candidatos, todas])
  const colunas: ColumnDef<PrevisaoRecompra>[] = [
    {
      id: "cliente",
      header: "Cliente",
      cell: ({ row }) => (
        <div>
          <p className="font-medium">{row.original.clienteNome}</p>
          <p className="text-xs text-muted-foreground">
            {row.original.cidade}
            {row.original.uf && ` - ${row.original.uf}`}
            {!row.original.localizacao && " · sem localização"}
          </p>
        </div>
      ),
    },
    { id: "prioridade", header: "Prioridade", cell: ({ row }) => <PrioridadeBadge p={row.original.prioridade} /> },
    { id: "confianca", header: "Confiança", cell: ({ row }) => <ConfiancaBadge c={row.original.confianca} /> },
    { id: "ultima", header: "Última compra", cell: ({ row }) => formatDate(row.original.ultimaCompraEm) },
    { id: "ciclo", header: "Ciclo", meta: { align: "right" }, cell: ({ row }) => (row.original.intervaloMedianoDias != null ? `${row.original.intervaloMedianoDias} d` : "—") },
    { id: "provavel", header: "Recompra provável", cell: ({ row }) => formatDate(row.original.dataProvavel) },
    { id: "peso", header: "Peso est.", meta: { align: "right" }, cell: ({ row }) => kg(row.original.pesoEstKg) },
    { id: "margem", header: "Margem est.", meta: { align: "right" }, cell: ({ row }) => formatMoney(row.original.margemEst) },
    {
      id: "plano",
      header: "No planejamento",
      cell: ({ row }) => {
        const s = situacaoNoPlano(plano, row.original.clienteId)
        if (s.dia)
          return (
            <span className="flex items-center gap-1.5 text-sm capitalize">
              <PontoCor cor={corDoDia(s.dia)} />
              {rotuloDia(s.dia)}
            </span>
          )
        return (
          <div className="flex flex-col items-start gap-1">
            {s.motivo && <span className="text-xs whitespace-nowrap text-muted-foreground">{MOTIVO[s.motivo]}</span>}
            <Button
              size="sm"
              variant="outline"
              onClick={(e) => {
                e.stopPropagation()
                onIncluir(row.original)
              }}
            >
              Incluir
            </Button>
          </div>
        )
      },
    },
  ]
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          Clientes com recompra prevista para a semana. Vale o contato antes da viagem para confirmar interesse: são estimativas, não pedidos.
        </p>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={todas} onCheckedChange={setTodas} />
          Mostrar baixa prioridade
        </label>
      </div>
      <DataTable columns={colunas} data={dados} onRowClick={(c) => onAbrir(c.clienteId)} empty="Nenhum cliente com recompra prevista para estes dias." />
    </div>
  )
}

function NaoAtribuidos({ plano, onAbrir, onIncluir }: { plano: PlanoRota; onAbrir: (id: string) => void; onIncluir: (n: NaoAtribuido) => void }) {
  const colunas: ColumnDef<NaoAtribuido>[] = [
    { accessorKey: "clienteNome", header: "Cliente", cell: ({ row }) => <span className="font-medium">{row.original.clienteNome}</span> },
    { id: "motivo", header: "Motivo", cell: ({ row }) => <ToneBadge tone="neutral">{MOTIVO[row.original.motivo]}</ToneBadge> },
    { accessorKey: "detalhe", header: "Detalhe", cell: ({ row }) => <span className="text-sm text-muted-foreground">{row.original.detalhe}</span> },
    {
      id: "acao",
      header: "",
      cell: ({ row }) =>
        row.original.motivo !== "sem_localizacao" && (
          <Button
            size="sm"
            variant="outline"
            onClick={(e) => {
              e.stopPropagation()
              onIncluir(row.original)
            }}
          >
            Incluir mesmo assim
          </Button>
        ),
    },
  ]
  return <DataTable columns={colunas} data={plano.naoAtribuidos} onRowClick={(n) => onAbrir(n.clienteId)} empty="Todos os candidatos foram atribuídos." />
}

function Historico({ plano }: { plano: PlanoRota }) {
  const nome = (id: string | null) => (id ? (plano.candidatos.find((c) => c.clienteId === id)?.clienteNome ?? id) : "")
  if (!plano.alteracoes.length) return <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma alteração: o planejamento está como foi sugerido.</p>
  return (
    <ol className="divide-y rounded-lg border bg-card text-sm">
      {[...plano.alteracoes].reverse().map((a, i) => (
        <li key={i} className="flex flex-wrap gap-x-2 px-3 py-2">
          <span className="text-muted-foreground tabular-nums">{formatDateTime(a.em)}</span>
          <span className="font-medium">{ACAO[a.acao]}</span>
          <span>{nome(a.clienteId)}</span>
          {a.acao !== "replanejar" && a.de && <span className="text-muted-foreground capitalize">de {rotuloDia(a.de)}</span>}
          {a.acao !== "replanejar" && a.para && a.para !== a.de && <span className="text-muted-foreground capitalize">para {rotuloDia(a.para)}</span>}
        </li>
      ))}
    </ol>
  )
}
