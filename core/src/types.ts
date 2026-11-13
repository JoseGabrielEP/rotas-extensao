// Tipos de domínio do planejamento de rotas.
// Contrato compartilhado com a web, que mantém uma cópia idêntica em web/src/lib/api/types.ts.
// Mantenha os dois arquivos em sincronia.

export type ID = string

export interface Paginated<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}

export interface ListParams {
  page?: number
  pageSize?: number
  search?: string
  sort?: string
}

export type StatusPedido = "orcamento" | "pedido" | "faturado" | "cancelado"
export type TipoPedido = "venda" | "bonificacao" | "troca"

/* ------------------------------------------------------------------ */
/* Dados comerciais mínimos                                             */
/* ------------------------------------------------------------------ */

export interface Endereco {
  cidade: string
  uf: string
}

export interface Cliente {
  id: ID
  razaoSocial: string
  nomeFantasia: string
  endereco: Endereco
  /** Coordenadas para o planejamento de rotas (pino no mapa). */
  localizacao?: Localizacao | null
  /** Bloqueado: fora das sugestões automáticas. */
  bloqueado: boolean
}

export interface Produto {
  id: ID
  nome: string
  unidade: string
  precoTabela: number
  pesoKg: number | null
  /** Custo unitário (CMV), usado para estimar a margem de contribuição. */
  custoUnitario?: number | null
}

export interface ItemPedido {
  produtoId: ID
  quantidade: number
  precoUnitario: number
  subtotal: number
}

export interface Pedido {
  id: ID
  tipo: TipoPedido
  status: StatusPedido
  clienteId: ID | null
  /** ISO 8601 */
  emissao: string
  itens: ItemPedido[]
}

/* ------------------------------------------------------------------ */
/* Logística e planejamento de rotas                                    */
/* ------------------------------------------------------------------ */

export interface GeoPonto {
  lat: number
  lng: number
}

/** Coordenadas do cliente. "manual" = pino posicionado pelo usuário (fonte confiável). */
export interface Localizacao extends GeoPonto {
  fonte: "manual" | "geocodificado"
  atualizadoEm: string
}

export interface SugestaoGeo extends GeoPonto {
  rotulo: string
  /** 0 a 1, informado pelo geocodificador. */
  confianca: number | null
}

export type EstrategiaRota = "logistica" | "equilibrada" | "rentabilidade"

export interface ConfigLogistica {
  fabrica: { nome: string; endereco: string; lat: number | null; lng: number | null }
  destinoFinal: "fabrica" | "ultimo_cliente"
  veiculo: {
    nome: string
    capacidadeKg: number | null
    /** Jornada máxima da viagem (deslocamento + paradas). */
    duracaoMaxMin: number | null
    /** HH:mm */
    horaSaida: string
    tempoParadaMin: number
  }
  /** Custos variáveis da viagem. null = não informado (a análise econômica fica desativada). */
  custos: { porKm: number | null; porHora: number | null; fixoViagem: number | null }
  estrategia: EstrategiaRota
  /** Dias de tolerância entre a data provável de recompra e o dia da entrega. */
  toleranciaDias: number
  /** Usada só quando as distâncias são estimadas em linha reta (sem serviço de mapas). */
  velocidadeMediaKmh: number
  /** Máximo de clientes sugeridos automaticamente por planejamento. */
  maxCandidatos: number
}

export type ConfiancaPrevisao = "alta" | "media" | "baixa" | "insuficiente"
export type PrioridadeCandidato = "alta" | "intermediaria" | "baixa"

/** Estimativa de recompra. Nunca afirma que o cliente está sem estoque. */
export interface PrevisaoRecompra {
  clienteId: ID
  clienteNome: string
  cidade: string
  uf: string
  localizacao: GeoPonto | null
  ultimaCompraEm: string | null
  comprasConsideradas: number
  intervaloMedianoDias: number | null
  /** AAAA-MM-DD */
  dataProvavel: string | null
  janela: { inicio: string; fim: string } | null
  pesoEstKg: number | null
  valorEst: number | null
  margemEst: number | null
  confianca: ConfiancaPrevisao
  prioridade: PrioridadeCandidato
  /** Dias selecionados compatíveis com a janela de recompra. */
  diasCompativeis: string[]
  fatores: string[]
  alertas: string[]
}

export type MotivoNaoAtribuido =
  | "capacidade"
  | "duracao_maxima"
  | "fora_da_janela"
  | "desvio_alto"
  | "sem_localizacao"
  | "confianca_insuficiente"
  | "limite_candidatos"
  | "removido_manual"
  | "dia_removido"

export interface ParadaRota {
  clienteId: ID
  clienteNome: string
  ordem: number
  origem: "sugerido" | "manual"
  /** Paradas fixadas não são movidas pelo replanejamento. */
  fixado: boolean
  pesoEstKg: number | null
  valorEst: number | null
  margemEst: number | null
  /** HH:mm estimado. */
  chegadaEst: string | null
  distanciaAnteriorM: number
  duracaoAnteriorS: number
}

export interface MetricasRota {
  paradas: number
  distanciaM: number
  duracaoS: number
  pesoKg: number
  /** Paradas sem peso estimado (o peso total fica subestimado). */
  pesoDesconhecido: number
  ocupacaoPercent: number | null
  excedeCapacidade: boolean
  excedeDuracao: boolean
  /** null quando os custos não estão configurados. */
  custo: number | null
  /** null quando falta custo de produto em algum pedido estimado. */
  margem: number | null
  /** margem − custo. */
  resultado: number | null
}

export interface DiaPlano {
  data: string
  paradas: ParadaRota[]
  metricas: MetricasRota
  /** Trajeto [lat, lng] para o mapa; null = desenhar linhas retas entre as paradas. */
  geometria: [number, number][] | null
}

export interface NaoAtribuido {
  clienteId: ID
  clienteNome: string
  motivo: MotivoNaoAtribuido
  detalhe: string
}

export interface AlteracaoPlano {
  em: string
  por: ID
  acao: "incluir" | "mover" | "remover" | "fixar" | "desafixar" | "replanejar" | "restaurar"
  clienteId: ID | null
  de: string | null
  para: string | null
}

export interface PlanoRota {
  id: ID
  nome: string
  /** Segunda-feira da semana planejada. */
  semanaInicio: string
  diasSelecionados: string[]
  dias: DiaPlano[]
  naoAtribuidos: NaoAtribuido[]
  candidatos: PrevisaoRecompra[]
  /** Clientes removidos manualmente (não voltam no replanejamento). */
  excluidos: ID[]
  totais: MetricasRota
  fonteDistancias: "ors" | "estimativa"
  alertas: string[]
  parametros: { config: ConfigLogistica; versaoModelo: string; versaoOtimizador: string; geradoEm: string }
  /** Primeira sugestão gerada, para restaurar. */
  original: { dias: DiaPlano[]; naoAtribuidos: NaoAtribuido[] }
  alteracoes: AlteracaoPlano[]
  status: "rascunho" | "salvo"
  observacoes: string
  criadoPor: ID
  criadoEm: string
  atualizadoEm: string
}

export type PlanoRotaResumo = Pick<
  PlanoRota,
  "id" | "nome" | "semanaInicio" | "diasSelecionados" | "totais" | "status" | "criadoEm" | "atualizadoEm"
>

export interface CenarioRota {
  paradas: { clienteId: ID; clienteNome: string }[]
  metricas: MetricasRota
}

export interface ImpactoInclusao {
  clienteId: ID
  clienteNome: string
  dia: string
  /** Dia em que o cliente já está neste planejamento (exclusividade semanal). */
  jaAtribuidoEm: string | null
  cenarioA: CenarioRota
  cenarioB: CenarioRota
  delta: { distanciaM: number; duracaoS: number; pesoKg: number; custo: number | null; margem: number | null; resultado: number | null }
  veredito: "melhora" | "neutro_inconclusivo" | "piora"
  /** "economica" quando há margem e custos; senão a avaliação é só de eficiência logística. */
  base: "economica" | "logistica"
  explicacao: string[]
}

export interface UsoGeoDia {
  data: string
  matrizes: number
  elementos: number
  rotas: number
  geocodificacoes: number
  falhas: number
}
