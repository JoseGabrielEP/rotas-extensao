import { BadRequestException, NotFoundException } from '@nestjs/common';

export function notFound(entidade = 'Registro'): never {
  throw new NotFoundException(`${entidade} não encontrado`);
}

export function badRequest(message: string): never {
  throw new BadRequestException(message);
}
