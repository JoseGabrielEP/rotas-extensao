import { Catch, HttpException, HttpStatus, Logger, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import { ErroRegra } from '@rotas-extensao/core';
import type { Response } from 'express';
import { ZodError } from 'zod';

/**
 * Padroniza erros como `{ statusCode, message, details? }`. O frontend exibe `message`
 * diretamente ao usuário, então ela deve ser sempre legível e nunca vazar detalhes internos.
 */
@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger('HttpError');

  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();

    if (exception instanceof ZodError) {
      const first = exception.issues[0];
      res.status(HttpStatus.BAD_REQUEST).json({
        statusCode: 400,
        message: first ? `${first.path.join('.') || 'corpo'}: ${first.message}` : 'Dados inválidos',
        details: exception.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
      return;
    }

    // Regra de negócio violada no core (o name cobre cópias duplicadas do módulo).
    if (exception instanceof ErroRegra || (exception instanceof Error && exception.name === 'ErroRegra')) {
      res.status(HttpStatus.BAD_REQUEST).json({ statusCode: 400, message: exception.message });
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const message =
        typeof body === 'string'
          ? body
          : Array.isArray((body as { message?: unknown }).message)
            ? ((body as { message: string[] }).message[0] ?? exception.message)
            : String((body as { message?: unknown }).message ?? exception.message);
      // `details` estruturado (ex.: conflito com o dia atual do cliente na rota) é repassado.
      const details = typeof body === 'object' ? (body as { details?: unknown }).details : undefined;
      res.status(status).json({ statusCode: status, message, ...(details !== undefined ? { details } : {}) });
      return;
    }

    this.logger.error(exception instanceof Error ? exception.stack : String(exception));
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({ statusCode: 500, message: 'Erro interno. Tente novamente.' });
  }
}
