# Jungle API

Backend demonstrativo para carteiras digitais e processamento de apostas,
construído com NestJS, TypeScript, Bun, PostgreSQL e MikroORM.

## Destaques

- Montantes tratados como strings decimais com `decimal.js`.
- Débitos protegidos por versão otimista e transação PostgreSQL.
- Inbox persistente com chave idempotente única.
- Ledger com saldo anterior/posterior e proteção por constraints e triggers.
- Paginação do ledger por cursor.
- Swagger, health checks e logs estruturados.
- Testes de concorrência contra PostgreSQL real.

## Objetivo

Demonstrar como organizar e testar um fluxo financeiro central: criar uma
Wallet, processar uma aposta e manter saldo, transação e ledger consistentes.
O projeto prioriza regras explícitas e persistência transacional. As
funcionalidades ainda ausentes estão identificadas abaixo, não apresentadas
como concluídas.

## Arquitetura e estrutura

O backend é um **monólito modular**. Os módulos de negócio partilham a mesma
aplicação NestJS e a base PostgreSQL.

```text
jungle_API/
├── .github/workflows/ci.yml
├── infra/                 # PostgreSQL local com Docker Compose
├── backend/
│   ├── src/
│   │   ├── migrations/
│   │   ├── modules/
│   │   │   ├── health/
│   │   │   ├── money/
│   │   │   ├── wallet/
│   │   │   └── wagering/
│   │   ├── shared/config/
│   │   ├── app.module.ts
│   │   └── main.ts
│   ├── test/
│   ├── package.json
│   └── bun.lock
├── ARCHITECTURE.md
└── README.md
```

## Stack

| Tecnologia             | Papel                                 |
| ---------------------- | ------------------------------------- |
| NestJS 10 e TypeScript | API modular e tipada                  |
| Bun 1.4.5              | Runtime, instalação e testes          |
| PostgreSQL 16          | Persistência transacional             |
| MikroORM 6             | ORM, migrations e lock otimista       |
| `decimal.js`           | Aritmética monetária                  |
| Docker Compose         | PostgreSQL para desenvolvimento local |

## Como executar localmente

### Pré-requisitos

- Git e Node.js.
- Bun `1.4.5`.
- Docker Desktop com Docker Compose.

### Configurar ambiente e iniciar

Na raiz do repositório, copiar os exemplos de ambiente e iniciar a base:

```powershell
Copy-Item infra\.env.example infra\.env
Copy-Item backend\.env.example backend\.env
docker compose --env-file infra\.env -f infra\docker-compose.yml up -d
docker compose --env-file infra\.env -f infra\docker-compose.yml ps
```

Depois, instalar dependências, aplicar migrations e iniciar a API:

```powershell
Set-Location backend
bun install --frozen-lockfile
bun run db:migration:up
bun run start:dev
```

Os exemplos de `.env` usam valores locais de desenvolvimento. `DATABASE_URL` é
obrigatório para a aplicação; não coloques credenciais reais no Git.

- API: <http://localhost:3000>
- Swagger: <http://localhost:3000/docs>
- Liveness: <http://localhost:3000/health/live>
- Readiness: <http://localhost:3000/health/ready>

Para parar a API, usa `Ctrl+C`. Para parar os containers sem apagar os dados,
na mesma sessão que está dentro de `backend`:

```powershell
Set-Location ..
docker compose --env-file infra\.env -f infra\docker-compose.yml down
```

## API disponível

Todos os valores monetários devem ser strings decimais, como `"25.50"`.

| Método | Rota                     | Resultado                            |
| ------ | ------------------------ | ------------------------------------ |
| `POST` | `/wallets`               | Cria Wallet (`201`)                  |
| `GET`  | `/wallets/:id`           | Consulta Wallet (`200`/`404`)        |
| `GET`  | `/wallets/:id/ledger`    | Lista movimentos com cursor          |
| `POST` | `/wagering/transactions` | Processa tentativa de aposta (`201`) |
| `GET`  | `/health/live`           | Liveness                             |
| `GET`  | `/health/ready`          | Readiness do PostgreSQL              |

### Criar Wallet

```http
POST /wallets
Content-Type: application/json

{
  "playerId": "player-123",
  "initialBalance": "100.00"
}
```

Saldo inicial positivo cria `OPENING` e `CREDIT` na mesma transação. Saldo zero
não cria lançamento.

### Processar aposta

```http
POST /wagering/transactions
Idempotency-Key: request-key-123
Content-Type: application/json

{
  "walletId": "123e4567-e89b-12d3-a456-426614174000",
  "providerId": "provider-1",
  "externalTransactionId": "transaction-456",
  "amount": "25.00",
  "expectedVersion": 1
}
```

Uma aposta aceite é persistida como `PROCESSED` e cria um `DEBIT` no ledger.
Saldo insuficiente ou versão desatualizada produz `REJECTED` sem lançamento.
Uma chave idempotente repetida resulta em `409 Conflict`; a resposta original
não é reproduzida.

## Testes e qualidade

Executar na pasta `backend`:

```powershell
bun run build
bun test
bun run test:e2e
bun run lint
```

Os testes de concorrência precisam do PostgreSQL e das migrations:

```powershell
bun run db:migration:up
bun test ./src/modules/wagering/wagering.spec.ts
```

Últimos resultados locais documentados em 3 de dezembro de 2026:

| Verificação                       | Resultado                                |
| --------------------------------- | ---------------------------------------- |
| Instalação com lockfile congelado | Passou                                   |
| Build                             | Passou                                   |
| `bun test`                        | 20 passaram                              |
| E2E                               | 1 passou                                 |
| Lint                              | Oxlint não iniciou: `bun: unknown error` |

O erro ao iniciar Oxlint não conta como lint aprovado. O CI instala
dependências, aplica migrations e executa `bun test`; ainda não executa build,
lint ou o e2e como etapas separadas.

## Limitações conhecidas

Este MVP ainda não implementa:

- SQS, Outbox, DLQ ou processamento assíncrono.
- Tipos financeiros além de `OPENING` e `BET`.
- Replay da resposta para uma chave idempotente repetida.
- Autenticação ou autorização do fornecedor.
- Modelo explícito de moeda, câmbio ou settlement.
- FK de `wager_transactions.wallet_id` ou unicidade composta para o ID externo.

Não o exponhas publicamente sem implementar e validar os controlos de
autenticação, autorização e operação exigidos pelo ambiente.

## Troubleshooting

- **A aplicação não inicia:** confirma `DATABASE_URL` em `backend\.env`.
- **PostgreSQL indisponível:** verifica `docker compose ... ps` e as variáveis
  em `infra\.env`.
- **Migration falha:** consulta o erro SQL e confirma a ligação antes de alterar
  migrations já aplicadas.
- **Chave repetida devolve `409`:** esse é o contrato atual; não há endpoint de
  replay do resultado anterior.
- **Lint falha ao iniciar:** a última execução local reportou
  `bun: unknown error`; isso não indica que o lint passou.

## Próximos passos sugeridos

1. Confirmar no enunciado os tipos de transação, referências e contrato de
   idempotência.
2. Decidir se uma repetição deve devolver a resposta original e persistir o
   resultado necessário.
3. Definir moeda e autenticação/autorização do fornecedor.
4. Adicionar build, lint funcional e e2e financeiro ao CI.
5. Se o desafio exigir processamento distribuído, desenhar Outbox, fila, retry
   e DLQ com testes de falhas.

## Contexto e documentação

O projeto foi desenvolvido em aproximadamente três dias, enquanto a stack era
nova. O foco foi aprender e entregar o fluxo financeiro principal; os itens em
falta estão descritos como limitações e próximos passos.
