import { Controller, Get, Module, Query } from '@nestjs/common';
import type { Cliente, Paginated } from '@rotas-extensao/core';
import { matches, paginate, str, type Query as Q } from '../../common/http/query';
import { MemoriaStore } from '../../common/store/memoria.store';

@Controller('clientes')
export class ClientesController {
  constructor(private readonly store: MemoriaStore) {}

  /** Lista paginada (busca por nome, razão social ou cidade); alimenta o seletor de clientes da web. */
  @Get()
  async listar(@Query() q: Q): Promise<Paginated<Cliente>> {
    const termo = str(q, 'search');
    const todos = await this.store.clientes.list();
    const filtrados = todos
      .filter((c) => matches(termo, c.nomeFantasia, c.razaoSocial, c.endereco.cidade))
      .sort((a, b) => a.nomeFantasia.localeCompare(b.nomeFantasia, 'pt-BR'));
    return paginate(filtrados, q);
  }
}

@Module({ controllers: [ClientesController] })
export class ClientesModule {}
