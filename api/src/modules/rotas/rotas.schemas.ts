// Validação de entrada. z.object remove chaves desconhecidas por padrão, o que impede
// "mass assignment" (ex.: enviar campos derivados do plano).
import { z } from 'zod';

const texto = (max = 200) => z.string().trim().max(max);
const obrigatorio = (max = 200) => z.string().trim().min(1, 'obrigatório').max(max);
const id = z.string().min(1).max(100);

const diaSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use AAAA-MM-DD').refine((v) => !Number.isNaN(Date.parse(v)), 'data inválida');
const custoOpcional = z.number().finite().min(0).max(1e6).nullable();

/** Atualização parcial da configuração de logística (objetos aninhados são mesclados no serviço). */
export const configLogisticaSchema = z
  .object({
    fabrica: z
      .object({
        nome: texto(),
        endereco: texto(500),
        lat: z.number().min(-90).max(90).nullable(),
        lng: z.number().min(-180).max(180).nullable(),
      })
      .partial(),
    destinoFinal: z.enum(['fabrica', 'ultimo_cliente']),
    veiculo: z
      .object({
        nome: texto(100),
        capacidadeKg: z.number().positive().max(1e6).nullable(),
        duracaoMaxMin: z.number().int().min(30).max(24 * 60).nullable(),
        horaSaida: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'use HH:mm'),
        tempoParadaMin: z.number().int().min(0).max(600),
      })
      .partial(),
    custos: z.object({ porKm: custoOpcional, porHora: custoOpcional, fixoViagem: custoOpcional }).partial(),
    estrategia: z.enum(['logistica', 'equilibrada', 'rentabilidade']),
    toleranciaDias: z.number().int().min(0).max(30),
    velocidadeMediaKmh: z.number().min(10).max(120),
    maxCandidatos: z.number().int().min(1).max(50),
  })
  .partial();

export const geocodificarSchema = z.object({ texto: obrigatorio(300) });

export const planoRotaSchema = z.object({
  nome: texto(100).optional(),
  dias: z.array(diaSchema).min(1, 'selecione ao menos um dia').max(7),
  estrategia: z.enum(['logistica', 'equilibrada', 'rentabilidade']).optional(),
});

export const planoUpdateSchema = z
  .object({ nome: obrigatorio(100), status: z.enum(['rascunho', 'salvo']), observacoes: texto(5000) })
  .partial();

export const simularInclusaoSchema = z.object({ clienteId: id, dia: diaSchema });
export const incluirParadaSchema = simularInclusaoSchema.extend({ mover: z.boolean().default(false) });
export const paradaUpdateSchema = z.object({ fixado: z.boolean().optional(), dia: diaSchema.optional() });
export const replanejarSchema = z.object({ dias: z.array(diaSchema).min(1).max(7).optional() }).default({});
