// Ponto de entrada do core: regras de previsão, otimização e rota, sem I/O.
export type {
  ID, Paginated, ListParams, StatusPedido, TipoPedido, Endereco, Cliente, Produto, ItemPedido, Pedido,
  GeoPonto, Localizacao, SugestaoGeo, EstrategiaRota, ConfigLogistica, ConfiancaPrevisao, PrioridadeCandidato,
  PrevisaoRecompra, MotivoNaoAtribuido, ParadaRota, MetricasRota, DiaPlano, NaoAtribuido, AlteracaoPlano,
  PlanoRota, PlanoRotaResumo, CenarioRota, ImpactoInclusao, UsoGeoDia,
} from './types';

export type { Matriz } from './geo';
export { FATOR_SINUOSIDADE, haversineM, estimarTrecho, matrizEstimada, chavePonto } from './geo';

export type { Custos, ParametrosRota, CandidatoRota, ContextoRota, Percurso, InfoParada } from './rota';
export { parametrosDe, economiaAtiva, custoViagem, percurso, pesoTotal, viabilidade, metricas, somarMetricas, montarDia } from './rota';

export type { ParadaFixa, EntradaOtimizacao, NaoAtribuidoOtim, ResultadoOtimizacao, Insercao } from './otimizador';
export { VERSAO_OTIMIZADOR, PREMIO_PRIORIDADE, premio, custoObjetivo, melhorInsercao, doisOpt, otimizar } from './otimizador';

export type { Previsao, EntradaPrevisao, ModeloRecompra, Classificacao } from './previsao';
export { diaIso, mediana, isVenda, ModeloIntervalo, afinidadeDia, classificar } from './previsao';

export type { EntradaImpacto } from './impacto';
export { avaliarInclusao } from './impacto';

export type {
  DeepPartial, MatrizPlano, PlanoDoc, DadosComerciais, MatrizComFonte, FonteGeo, EntradaPlanejamento, PlanoCalculado,
} from './planejamento';
export {
  MESES_HISTORICO, MAX_LISTADOS, FABRICA_ID, LOGISTICA_PADRAO, ErroRegra, geoEstimado, diaCurto, semanaDe,
  mesclarConfig, exigirFabrica, validarDias, exigirDiaDoPlano, preverClientes, contexto, rotasDe, sequencia, diaDe,
  infoParadas, registrar, ordenarNaoAtribuidos, alertasDoPlano, montarMatriz, recalcular, planejarSemana, publico,
} from './planejamento';

export type { DadosDemo } from './demo';
export { EMPRESA_DEMO, USUARIO_DEMO, LOGISTICA_DEMO, gerarDadosDemo } from './demo';
