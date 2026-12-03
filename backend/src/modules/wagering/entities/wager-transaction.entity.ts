import { randomUUID } from 'node:crypto';
import {
  Entity,
  Enum,
  OptionalProps,
  PrimaryKey,
  Property,
} from '@mikro-orm/core';

export enum WagerTransactionStatus {
  PENDING = 'PENDING',
  PROCESSED = 'PROCESSED',
  REJECTED = 'REJECTED',
}

export enum WagerTransactionKind {
  OPENING = 'OPENING',
  BET = 'BET',
}

export interface WagerTransaction {
  [OptionalProps]?: 'id' | 'kind' | 'status' | 'createdAt';
}

@Entity({ tableName: 'wager_transactions' })
export class WagerTransaction {
  @PrimaryKey({ type: 'uuid' })
  id: string = randomUUID();

  @Property({ columnType: 'uuid' })
  walletId!: string;

  @Property()
  providerId!: string;

  @Property()
  externalTransactionId!: string;

  @Property()
  idempotencyKey!: string;

  @Property({ columnType: 'numeric(19,2)' })
  amount!: string;

  @Enum({
    items: () => WagerTransactionKind,
    nativeEnumName: 'wager_transaction_kind',
  })
  kind = WagerTransactionKind.BET;

  @Enum({
    items: () => WagerTransactionStatus,
    nativeEnumName: 'wager_transaction_status',
  })
  status = WagerTransactionStatus.PENDING;

  @Property()
  createdAt = new Date();
}
