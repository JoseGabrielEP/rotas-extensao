# rotas-extensao

Projeto da disciplina de Extensão Universitária (BSI - IFC Camboriú).

Sistema web para ajudar a Buenas Nutrição Animal a prever quando cada cliente deve voltar a comprar ração e a montar as rotas de entrega da semana com antecedência, diminuindo os pedidos de última hora.

Os dados usados aqui são todos fictícios (clientes e pedidos gerados pelo próprio sistema para teste).

## O que tem no projeto

- `core/` - regras do sistema (previsão de recompra, montagem das rotas, custos)
- `api/` - API em NestJS
- `web/` - tela de planejamento (React + mapa)
- `scripts/` - simulação das rotas pelo terminal

## Publicação

O sistema está publicado: a tela (`web/`) fica na Vercel e a API (`api/`) no Render.

- Na Vercel, a variável `VITE_API_URL` aponta para o endereço da API no Render (terminando em `/api`).
- No Render, a variável `CORS_ORIGINS` recebe o endereço da tela na Vercel.

## Estimativa de economia

Com os dados simulados de uma semana (20 entregas), o planejamento junta as paradas em 3 viagens: 843 km e cerca de R$ 3.616.

Na operação real, os pedidos emergenciais causam em média uns 300 km de desvio por semana. Com R$ 3,20/km + R$ 45/h a 70 km/h (≈ R$ 3,84 por km rodado), a economia estimada fica em torno de:

| | Por semana | Por mês |
|---|---|---|
| Todos os desvios evitados | R$ 1.150 (300 km) | R$ 5.000 |
| Metade dos desvios evitados | R$ 580 (150 km) | R$ 2.500 |

Os custos ficam na configuração de logística e podem ser trocados pelos valores reais da empresa.

## Como rodar localmente

Precisa do Node.js 24.9 ou mais novo.

```bash
# na pasta raiz: instala as dependências da API e da tela
npm run setup

# terminal 1: API em http://localhost:3000/api
npm run dev:api

# terminal 2: tela em http://localhost:5173
npm run dev:web
```

A API já sobe com clientes e pedidos fictícios. Abra http://localhost:5173, clique em **Novo planejamento** e escolha os dias da semana.

### Simulação com dados de exemplo (seed)

Com a API rodando, em outro terminal:

```bash
npm run seed
```

O comando cria três planejamentos de exemplo nas próximas semanas, um para cada estratégia (equilibrada, rentabilidade e logística), e deixa o primeiro salvo. Depois é só abrir a tela e navegar por eles: mapa, paradas, custos, inclusão e remoção de clientes.

- Os dados ficam em memória: ao reiniciar a API, rode `npm run seed` de novo.
- Se a API já tiver planejamentos, o seed não cria nada; para criar mesmo assim: `npm run seed -- --forcar`.
- Para outra URL da API: `API_URL=http://localhost:3000/api npm run seed`.

### Só no terminal

Para ver o resultado do planejamento sem subir a API nem a tela:

```bash
npm run rotas:simular
```

## Testes

```bash
npm test
```

## Observações

- Sem configurar nada, as distâncias são calculadas em linha reta (aproximado). Para usar distâncias reais pelas estradas dá pra colocar uma chave do openrouteservice no `api/.env` (tem um exemplo em `api/.env.example`).
- A API (inclusive a publicada) trabalha com os dados fictícios gerados por ela mesma, guardados em memória: ao reiniciar, tudo volta ao estado inicial. O banco PostgreSQL (Neon) entra junto com os dados reais da empresa.
- Na pasta `api/bruno` tem as requisições da API para testar no Bruno.

## Autor

José Gabriel Ebling Pasinato
