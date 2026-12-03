# Visão Geral da Arquitetura

- Guia compacto da arquitetura atual do Jungle API. Descreve o código existente
- e separa claramente as limitações e propostas futuras.
- Última revisão documentada: 3 de dezembro de 2026.

## 1. Estrutura do projeto

O repositório contém um backend NestJS organizado como **monólito modular**.
Wallet, Wagering, Money e Health são módulos da mesma aplicação e partilham a
mesma base PostgreSQL. Não existe frontend neste repositório.

```text
jungle_API/
├── .github/workflows/ci.yml
├── infra/
│   ├── .env.example
│   └── docker-compose.yml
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
│   ├── .env.example
│   ├── package.json
│   └── bun.lock
├── ARCHITECTURE.md
└── README.md
```

`modules/` concentra regras e adaptadores por contexto. `migrations/` versiona
o schema PostgreSQL. `shared/config/` configura o MikroORM. `infra/` fornece
PostgreSQL local; não contém lógica de domínio. `test/` mantém testes HTTP,
DTOs e serviços.

## 2. Diagrama de sistema de alto nível

### Contexto

```mermaid
flowchart LR
    Provider[Fornecedor ou cliente HTTP]
    Operator[Desenvolvedor / operador]
    API[Jungle API - NestJS]
    DB[(PostgreSQL 16)]
    Queue[Fila futura - não implementada]

    Provider -->|HTTP: Wallet e apostas| API
    Operator -->|Migrations, testes e logs| API
    API -->|MikroORM / transações SQL| DB
    API -.->|Sem integração atual| Queue
```

### Aposta processada

```mermaid
sequenceDiagram
    participant C as Cliente HTTP
    participant W as WageringService
    participant Wallet as WalletService
    participant DB as PostgreSQL

    C->>W: POST + Idempotency-Key
    W->>DB: BEGIN e inserir Inbox
    W->>Wallet: debit(wallet, amount, expectedVersion)
    Wallet->>DB: validar versão e saldo
    W->>DB: gravar BET, DEBIT Ledger e processedAt
    W->>DB: COMMIT
    W-->>C: 201 PROCESSED
```

Inbox, débito, WagerTransaction e LedgerEntry são confirmados na mesma
transação. Se o saldo for insuficiente ou a versão estiver desatualizada, a
tentativa inicial é revertida e a aposta `REJECTED` é persistida noutra
transação, sem débito nem lançamento de ledger. Uma chave já usada falha na
constraint única e resulta em `409`; a resposta anterior não é reproduzida.

## 3. Componentes essenciais

| Componente          | Responsabilidade                         | Implementação atual                                             |
| ------------------- | ---------------------------------------- | --------------------------------------------------------------- |
| `Money`             | Aritmética monetária sem `number`        | `decimal.js`; entrada e saída como string                       |
| `Wallet`            | Saldo e versão otimista                  | `numeric(19,2)`; bloqueio otimista do MikroORM                  |
| `WalletService`     | Criar, consultar e debitar Wallet        | Crédito inicial positivo e consulta paginada do ledger          |
| `WageringService`   | Coordenar Inbox, débito e aposta         | Fluxo síncrono `BET` em transação PostgreSQL                    |
| `InboxMessage`      | Reservar chave de idempotência           | `idempotency_key` única globalmente                             |
| `WagerTransaction`  | Registar o resultado da operação         | Tipos `OPENING`/`BET`; estados `PENDING`/`PROCESSED`/`REJECTED` |
| `WalletLedgerEntry` | Registar movimentos e snapshots do saldo | `CREDIT`/`DEBIT`, saldos anterior e posterior                   |
| Health              | Expor liveness e readiness               | `/health/live` e `/health/ready`                                |
| Bootstrap           | Compor módulos e infraestrutura HTTP     | NestJS, ValidationPipe, Swagger e Pino                          |

### Regras financeiras atuais

- Montantes atravessam a API como strings decimais; Money rejeita mais de duas
  casas decimais.
- Uma Wallet não pode ter saldo negativo. A aplicação valida o débito e o
  PostgreSQL também aplica uma constraint de saldo.
- Saldo inicial positivo cria um `OPENING` e um `CREDIT` no ledger. Saldo zero
  não cria esses registos.
- Aposta `PROCESSED` cria `BET` e `DEBIT` no ledger. Aposta `REJECTED` não cria
  lançamento financeiro.
- O ledger é protegido contra `UPDATE`, `DELETE` e `TRUNCATE` por triggers.
  Essa proteção não substitui privilégios mínimos na role da base de dados.
- A paginação do ledger usa cursor Base64URL com timestamp e UUID, ordenados
  de forma decrescente.

## 4. Armazenamento de dados

PostgreSQL 16 é a fonte persistente. O schema é alterado por migrations
MikroORM; `synchronize` não está ativado.

```mermaid
erDiagram
    WALLETS ||--o{ WALLET_LEDGER_ENTRIES : records
    WAGER_TRANSACTIONS ||--o{ WALLET_LEDGER_ENTRIES : explains

    WALLETS {
        uuid id PK
        varchar player_id
        numeric balance
        int version
    }

    INBOX_MESSAGES {
        uuid id PK
        varchar idempotency_key UK
        timestamptz processed_at
    }

    WAGER_TRANSACTIONS {
        uuid id PK
        uuid wallet_id
        varchar provider_id
        varchar external_transaction_id
        numeric amount
        enum kind
        enum status
    }

    WALLET_LEDGER_ENTRIES {
        uuid id PK
        uuid wallet_id FK
        uuid transaction_id FK
        enum direction
        numeric amount
        numeric balance_before
        numeric balance_after
    }
```

| Tabela                  | Papel e restrições principais                                                          |
| ----------------------- | -------------------------------------------------------------------------------------- |
| `wallets`               | UUID, `player_id`, saldo `numeric(19,2)`, versão e timestamps; saldo não negativo      |
| `inbox_messages`        | UUID, chave idempotente única global e `processed_at` nullable                         |
| `wager_transactions`    | Wallet, fornecedor, identificador externo, montante, tipo, estado e timestamp          |
| `wallet_ledger_entries` | FK para Wallet e transação; valor positivo, direção, snapshots e constraint aritmética |

O ledger tem unicidade por Wallet e transação e índice cronológico por Wallet,
timestamp e UUID. `wager_transactions.wallet_id` **não** tem FK para Wallet;
Inbox **não** tem FK para WagerTransaction. Também não há constraint composta
única por `provider_id` e `external_transaction_id`, nem resposta HTTP
persistida para replay.

Enums atuais:

- `wager_transaction_kind`: `OPENING`, `BET`.
- `wager_transaction_status`: `PENDING`, `PROCESSED`, `REJECTED`.
- `ledger_direction`: `CREDIT`, `DEBIT`.

`PENDING` existe como estado da entidade; não há worker ou processamento
assíncrono que faça a transição.

## 5. Integrações externas e APIs

### API HTTP atual

| Método | Rota                     | Resultado                          |
| ------ | ------------------------ | ---------------------------------- |
| `POST` | `/wallets`               | Cria Wallet; `201`                 |
| `GET`  | `/wallets/:id`           | Consulta Wallet; `200` ou `404`    |
| `GET`  | `/wallets/:id/ledger`    | Lista movimentos com cursor; `200` |
| `POST` | `/wagering/transactions` | Tenta processar aposta; `201`      |
| `GET`  | `/health/live`           | Liveness                           |
| `GET`  | `/health/ready`          | Readiness dependente do PostgreSQL |

Swagger está disponível em `/docs`. O pedido de aposta inclui `walletId`,
`providerId`, `externalTransactionId`, `amount` e `expectedVersion`; o header
`Idempotency-Key` é obrigatório. Saldo insuficiente ou versão stale é persistido
como `REJECTED` com `201`. Chave repetida resulta em `409 Conflict`; não há
endpoint para consultar ou repetir a resposta anterior.

Não há integração de saída com fornecedores, serviços de pagamento ou broker.
O fornecedor é atualmente apenas um caller HTTP. SQS, Outbox, DLQ, retries
distribuídos e consumidor de mensagens **não estão implementados**.

## 6. Implantação e infraestrutura

### Desenvolvimento local

Requisitos usados pelo projeto: Bun `1.4.5`, Docker Compose e Node.js para
ferramentas que dependem do runtime Node.

Na raiz do repositório, preparar os exemplos locais e iniciar PostgreSQL:

```powershell
Copy-Item infra\.env.example infra\.env
Copy-Item backend\.env.example backend\.env
docker compose --env-file infra\.env -f infra\docker-compose.yml up -d
Set-Location backend
bun install --frozen-lockfile
bun run db:migration:up
bun run start:dev
```

API: `http://localhost:3000`; Swagger: `http://localhost:3000/docs`.
`DATABASE_URL` é obrigatório. Os exemplos usam credenciais apenas para
desenvolvimento. Para parar a API, usar `Ctrl+C`; para parar os containers sem
apagar o volume, voltar à raiz e executar:

```powershell
Set-Location ..
docker compose --env-file infra\.env -f infra\docker-compose.yml down
```

### CI e execução publicada

GitHub Actions inicia PostgreSQL 16, instala Bun `1.4.5`, executa
`bun install --frozen-lockfile`, aplica migrations e corre `bun test`. O
workflow atual **não** executa build, lint ou `test:e2e` como etapas separadas.
Não há configuração de implantação de produção neste repositório.

## 7. Considerações de segurança

- Os controllers financeiros não implementam autenticação nem autorização.
  Conhecer um UUID de Wallet não concede autorização segura.
- Não há assinatura HMAC, token de fornecedor, rate limiting ou TLS configurado
  pela aplicação local. Não expor esta API publicamente como está.
- `.env` é local e ignorado pelo Git; `.env.example` contém valores de
  desenvolvimento, não credenciais para produção.
- O ledger tem triggers de imutabilidade, mas uma role privilegiada pode
  contorná-los. Em produção, usar credenciais de aplicação com privilégio
  mínimo e backups que preservem constraints e triggers.
- Pino produz logs estruturados e usa `X-Correlation-Id`; não deve receber
  segredos ou tokens.

## 8. Ambiente de desenvolvimento e testes

Com PostgreSQL disponível e migrations aplicadas, executar na pasta `backend`:

```powershell
bun run build
bun test
bun run test:e2e
bun run lint
```

Os testes existentes cobrem Money, DTOs, serviços, controller e concorrência
contra PostgreSQL real. A integração inclui duas apostas sobre saldo limitado
e 50 pedidos concorrentes com a mesma chave idempotente. Os últimos resultados
locais documentados em 3 de dezembro de 2026:

| Verificação                     | Resultado registado                      |
| ------------------------------- | ---------------------------------------- |
| `bun install --frozen-lockfile` | Passou                                   |
| `bun run build`                 | Passou                                   |
| `bun test`                      | 20 testes passaram                       |
| `bun run test:e2e`              | 1 teste passou                           |
| `bun run lint`                  | Oxlint não iniciou: `bun: unknown error` |

A falha ao iniciar Oxlint não é considerada lint aprovado. O e2e atual cobre o
endpoint raiz; não cobre o fluxo financeiro HTTP completo. Não há testes de
falhas de broker, pois o broker ainda não existe.

## 9. Considerações futuras e decisões

### Limitações e próximos passos

1. Confirmar no enunciado contrato de idempotência, códigos HTTP, referências e
   tipos financeiros.
2. Persistir o resultado associado à Inbox e decidir quando repetir a resposta
   original; diferenciar payload igual de payload divergente.
3. Decidir currency e acrescentar a moeda ao domínio, API e schema se exigido.
4. Reforçar integridade: FK de `wager_transactions.wallet_id` e unicidade
   apropriada para identificadores externos.
5. Implementar autenticação e autorização do fornecedor antes de exposição
   pública.
6. Só se for requisito, desenhar Outbox, fila, retries e DLQ em conjunto,
   incluindo testes de redelivery e falhas.
7. Adicionar build, lint funcional e e2e financeiro ao CI.

### Decisões arquiteturais resumidas

| Decisão                                    | Motivo / consequência                                              |
| ------------------------------------------ | ------------------------------------------------------------------ |
| Monólito modular, não microsserviços       | Escopo pequeno; mantém transações locais simples                   |
| PostgreSQL e migrations                    | Durabilidade, transações e constraints explícitas                  |
| `decimal.js` e strings monetárias          | Evita aritmética financeira com `number`                           |
| Lock otimista por versão                   | Detecta concorrência; versão stale pode ser `REJECTED`             |
| Inbox com unique constraint                | Evita segundo débito pela mesma chave, mas hoje devolve `409`      |
| Débito, aposta e ledger na mesma transação | Evita commit parcial do movimento financeiro                       |
| Sem SQS/Outbox/DLQ nesta entrega           | Fluxo permanece síncrono; requisito distribuído continua em aberto |
| Sem currency e autenticação                | Limitações conhecidas; não considerar pronto para produção         |

## 10. Identificação do projeto

- **Nome:** Jungle API.
- **Repositório:** [fernandocostamabundadev/jungle_API](https://github.com/fernandocostamabundadev/jungle_API).
- **Objetivo:** demonstrar uma API backend para Wallet e processamento de
  apostas com consistência financeira.
- **Stack:** NestJS 10, TypeScript, Bun, MikroORM 6, PostgreSQL 16 e
  `decimal.js`.
- **Contexto:** desafio técnico desenvolvido em aproximadamente três dias,
  enquanto a stack era nova. O escopo priorizou o fluxo financeiro central;
  as funcionalidades ausentes estão identificadas como limitações, não como
  entregues.
- **Última revisão documentada:** 2026-12-03.

## 11. Glossário

| Termo                  | Significado                                                                                        |
| ---------------------- | -------------------------------------------------------------------------------------------------- |
| **Inbox**              | Reserva persistente de uma chave idempotente.                                                      |
| **Idempotência**       | Evita processar novamente uma operação com a mesma chave; este MVP não repete a resposta original. |
| **Ledger**             | Histórico de créditos e débitos com snapshots do saldo.                                            |
| **Money**              | Valor decimal do domínio, representado como string nas fronteiras.                                 |
| **Optimistic locking** | Verificação da versão da Wallet para detetar atualizações concorrentes.                            |
| **Outbox**             | Padrão futuro para persistir eventos na mesma transação do domínio antes da publicação.            |
| **Readiness**          | Verifica se a aplicação pode atender pedidos dependentes do PostgreSQL.                            |
| **SQS / DLQ**          | Fila e fila de mensagens não processadas; não implementadas neste projeto.                         |
| **Wager**              | Pedido de aposta recebido pela API.                                                                |
| **WagerTransaction**   | Registo persistido do resultado de uma abertura ou aposta.                                         |
| **Wallet**             | Carteira com saldo atual e versão otimista.                                                        |
