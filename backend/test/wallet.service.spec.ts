import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { EntityManager } from '@mikro-orm/core';
import { describe, expect, it } from 'bun:test';
import {
  LedgerDirection,
  WalletLedgerEntry,
} from '../src/modules/wallet/entities/wallet-ledger-entry.entity';
import { Wallet } from '../src/modules/wallet/entities/wallet.entity';
import { WalletService } from '../src/modules/wallet/services/wallet.service';
import {
  WagerTransaction,
  WagerTransactionKind,
} from '../src/modules/wagering/entities/wager-transaction.entity';

const createHarness = (walletToFind: Wallet | null = null) => {
  let transactionCount = 0;
  const persisted: object[] = [];
  let lockArguments: [string, number] | undefined;

  const repository = {
    findWithLock: async (id: string, expectedVersion: number) => {
      lockArguments = [id, expectedVersion];
      return walletToFind;
    },
  };

  const createEntity = <T extends object>(
    entity: new () => T,
    data: Partial<T>,
  ): T => Object.assign(new entity(), data);

  const transactionalEntityManager = {
    create: createEntity,
    persist: (entity: object) => persisted.push(entity),
    getRepository: () => repository,
  };

  const em = {
    create: createEntity,
    persist: (entity: object) => persisted.push(entity),
    getRepository: () => repository,
    transactional: async <T>(
      callback: (transactionalEm: EntityManager) => T | Promise<T>,
    ): Promise<T> => {
      transactionCount += 1;
      return callback(transactionalEntityManager as unknown as EntityManager);
    },
  };

  return {
    service: new WalletService(em as unknown as EntityManager),
    get transactionCount() {
      return transactionCount;
    },
    get persisted() {
      return persisted;
    },
    get lockArguments() {
      return lockArguments;
    },
  };
};

describe('WalletService', () => {
  it('records an opening credit when creating a wallet with an initial balance', async () => {
    const harness = createHarness();

    const wallet = await harness.service.create('player-1', '25.5');

    expect(harness.transactionCount).toBe(1);
    expect(harness.persisted[0]).toBe(wallet);
    expect(wallet.balance).toBe('25.50');
    expect(harness.persisted).toHaveLength(3);
    expect(harness.persisted[1]).toBeInstanceOf(WagerTransaction);
    expect((harness.persisted[1] as WagerTransaction).kind).toBe(
      WagerTransactionKind.OPENING,
    );
    expect(harness.persisted[2]).toBeInstanceOf(WalletLedgerEntry);
    expect(harness.persisted[2] as WalletLedgerEntry).toMatchObject({
      direction: LedgerDirection.CREDIT,
      amount: '25.50',
      balanceBefore: '0.00',
      balanceAfter: '25.50',
    });
  });

  it('does not create an opening credit for a zero balance', async () => {
    const harness = createHarness();

    await harness.service.create('player-1', '0');

    expect(harness.persisted).toHaveLength(1);
    expect(harness.persisted[0]).toBeInstanceOf(Wallet);
  });

  it('debits using the requested optimistic-lock version', async () => {
    const wallet = Object.assign(new Wallet(), {
      playerId: 'player-1',
      balance: '100.00',
    });
    const harness = createHarness(wallet);

    const result = await harness.service.debit(wallet.id, '20.00', 3);

    expect(harness.transactionCount).toBe(1);
    expect(harness.lockArguments).toEqual([wallet.id, 3]);
    expect(result.wallet.balance).toBe('80.00');
    expect(result.balanceBefore).toBe('100.00');
  });

  it('rejects a debit that exceeds the wallet balance', async () => {
    const wallet = Object.assign(new Wallet(), {
      playerId: 'player-1',
      balance: '10.00',
    });
    const harness = createHarness(wallet);

    await expect(
      harness.service.debit(wallet.id, '10.01', wallet.version),
    ).rejects.toThrow(BadRequestException);

    expect(wallet.balance).toBe('10.00');
  });

  it('reports a missing wallet', async () => {
    const harness = createHarness();

    await expect(
      harness.service.debit('missing-wallet', '1.00', 1),
    ).rejects.toThrow(NotFoundException);
  });
});
