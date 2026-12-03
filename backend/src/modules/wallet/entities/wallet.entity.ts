import { randomUUID } from 'node:crypto';
import {
  Check,
  Entity,
  EntityRepositoryType,
  OptionalProps,
  PrimaryKey,
  Property,
} from '@mikro-orm/core';
import { WalletRepository } from '../repositories/wallet.repository';

export interface Wallet {
  [EntityRepositoryType]?: WalletRepository;
  [OptionalProps]?: 'id' | 'version' | 'createdAt' | 'updatedAt';
}

@Entity({
  tableName: 'wallets',
  repository: () => WalletRepository,
})
@Check({ expression: 'balance >= 0' })
export class Wallet {
  @PrimaryKey({ type: 'uuid' })
  id: string = randomUUID();

  @Property()
  playerId!: string;

  @Property({ columnType: 'numeric(19,2)' })
  balance!: string;

  @Property({ version: true })
  version = 1;

  @Property({ onCreate: () => new Date() })
  createdAt = new Date();

  @Property({ onCreate: () => new Date(), onUpdate: () => new Date() })
  updatedAt = new Date();
}
