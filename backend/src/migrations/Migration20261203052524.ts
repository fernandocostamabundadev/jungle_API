import { Migration } from '@mikro-orm/migrations';

export class Migration20261203052524 extends Migration {

  override async up(): Promise<void> {
    this.addSql(`create type "wager_transaction_status" as enum ('PENDING', 'PROCESSED', 'REJECTED');`);
    this.addSql(`create table "inbox_messages" ("id" uuid not null, "idempotency_key" varchar(255) not null, "processed_at" timestamptz null, constraint "inbox_messages_pkey" primary key ("id"));`);
    this.addSql(`alter table "inbox_messages" add constraint "inbox_messages_idempotency_key_unique" unique ("idempotency_key");`);

    this.addSql(`create table "wager_transactions" ("id" uuid not null, "wallet_id" uuid not null, "provider_id" varchar(255) not null, "external_transaction_id" varchar(255) not null, "idempotency_key" varchar(255) not null, "amount" numeric(19,2) not null, "status" "wager_transaction_status" not null default 'PENDING', "created_at" timestamptz not null, constraint "wager_transactions_pkey" primary key ("id"));`);
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "inbox_messages" cascade;`);

    this.addSql(`drop table if exists "wager_transactions" cascade;`);

    this.addSql(`drop type "wager_transaction_status";`);
  }

}
