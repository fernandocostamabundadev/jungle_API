import { EntityRepository, LockMode } from '@mikro-orm/core';
import type { Wallet } from '../entities/wallet.entity';

export class WalletRepository extends EntityRepository<Wallet> {
  findWithLock(id: string, expectedVersion: number): Promise<Wallet | null> {
    return this.findOne(
      { id },
      {
        lockMode: LockMode.OPTIMISTIC,
        lockVersion: expectedVersion,
      },
    );
  }
}
