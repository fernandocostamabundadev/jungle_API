import { Migration } from '@mikro-orm/migrations';

export class Migration20261203082300 extends Migration {
  override async up(): Promise<void> {
    this.addSql(`
      create function prevent_wallet_ledger_entry_changes()
      returns trigger
      language plpgsql
      as $$
      begin
        raise exception 'Wallet ledger entries are immutable.';
      end;
      $$;
    `);
    this.addSql(`
      create trigger wallet_ledger_entries_immutable
      before update or delete on wallet_ledger_entries
      for each row execute function prevent_wallet_ledger_entry_changes();
    `);
    this.addSql(`
      create trigger wallet_ledger_entries_truncate_immutable
      before truncate on wallet_ledger_entries
      for each statement execute function prevent_wallet_ledger_entry_changes();
    `);
  }

  override async down(): Promise<void> {
    this.addSql(
      `drop trigger if exists wallet_ledger_entries_truncate_immutable on wallet_ledger_entries;`,
    );
    this.addSql(
      `drop trigger if exists wallet_ledger_entries_immutable on wallet_ledger_entries;`,
    );
    this.addSql(
      `drop function if exists prevent_wallet_ledger_entry_changes();`,
    );
  }
}
