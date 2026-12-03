import { Migration } from '@mikro-orm/migrations';

export class Migration20261203081625 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create type "wager_transaction_kind" as enum ('OPENING', 'BET');`,
    );
    this.addSql(`create type "ledger_direction" as enum ('DEBIT', 'CREDIT');`);
    this.addSql(
      `create table "wallet_ledger_entries" ("id" uuid not null, "wallet_id" uuid not null, "transaction_id" uuid not null, "direction" "ledger_direction" not null, "amount" numeric(19,2) not null, "balance_before" numeric(19,2) not null, "balance_after" numeric(19,2) not null, "created_at" timestamptz(3) not null, constraint "wallet_ledger_entries_pkey" primary key ("id"), constraint "wallet_ledger_entries_balance_check" check ((direction = 'DEBIT' AND balance_after = balance_before - amount) OR (direction = 'CREDIT' AND balance_after = balance_before + amount)), constraint "wallet_ledger_entries_amount_check" check (amount > 0));`,
    );
    this.addSql(
      `create index "wallet_ledger_entries_wallet_id_created_at_id_index" on "wallet_ledger_entries" ("wallet_id", "created_at", "id");`,
    );
    this.addSql(
      `alter table "wallet_ledger_entries" add constraint "wallet_ledger_entries_wallet_id_transaction_id_unique" unique ("wallet_id", "transaction_id");`,
    );

    this.addSql(
      `alter table "wallet_ledger_entries" add constraint "wallet_ledger_entries_wallet_id_foreign" foreign key ("wallet_id") references "wallets" ("id") on update cascade;`,
    );
    this.addSql(
      `alter table "wallet_ledger_entries" add constraint "wallet_ledger_entries_transaction_id_foreign" foreign key ("transaction_id") references "wager_transactions" ("id") on update cascade;`,
    );

    this.addSql(
      `alter table "wager_transactions" add column "kind" "wager_transaction_kind" not null default 'BET';`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "wallet_ledger_entries" cascade;`);

    this.addSql(`alter table "wager_transactions" drop column "kind";`);

    this.addSql(`drop type "wager_transaction_kind";`);
    this.addSql(`drop type "ledger_direction";`);
  }
}
