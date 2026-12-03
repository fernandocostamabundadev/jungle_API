import { randomUUID } from 'node:crypto';
import {
  Check,
  Entity,
  Enum,
  Index,
  ManyToOne,
  OptionalProps,
  PrimaryKey,
  Property,
  Unique,
} from '@mikro-orm/core';
import { WagerTransaction } from '../../wagering/entities/wager-transaction.entity';
import { Wallet } from './wallet.entity';

export enum LedgerDirection {
  DEBIT = 'DEBIT',
  CREDIT = 'CREDIT',
}

export interface WalletLedgerEntry {
  [OptionalProps]?: 'id' | 'createdAt';
}

@Entity({ tableName: 'wallet_ledger_entries' })
@Unique({ properties: ['wallet', 'transaction'] })
@Index({ properties: ['wallet', 'createdAt', 'id'] })
@Check({
  name: 'wallet_ledger_entries_amount_check',
  expression: 'amount > 0',
})
@Check({
  name: 'wallet_ledger_entries_balance_check',
  expression:
    "(direction = 'DEBIT' AND balance_after = balance_before - amount) OR (direction = 'CREDIT' AND balance_after = balance_before + amount)",
})
export class WalletLedgerEntry {
  @PrimaryKey({ type: 'uuid' })
  id: string = randomUUID();

  @ManyToOne(() => Wallet)
  wallet!: Wallet;

  @ManyToOne(() => WagerTransaction)
  transaction!: WagerTransaction;

  @Enum({
    items: () => LedgerDirection,
    nativeEnumName: 'ledger_direction',
  })
  direction!: LedgerDirection;

  @Property({ columnType: 'numeric(19,2)' })
  amount!: string;

  @Property({ columnType: 'numeric(19,2)' })
  balanceBefore!: string;

  @Property({ columnType: 'numeric(19,2)' })
  balanceAfter!: string;

  @Property({ columnType: 'timestamptz(3)' })
  createdAt = new Date();
}
