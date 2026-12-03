import {
  EntityManager,
  UniqueConstraintViolationException,
} from '@mikro-orm/core';
import { describe, expect, it } from 'bun:test';
import {
  LedgerDirection,
  WalletLedgerEntry,
} from '../src/modules/wallet/entities/wallet-ledger-entry.entity';
import { Wallet } from '../src/modules/wallet/entities/wallet.entity';
import { WalletService } from '../src/modules/wallet/services/wallet.service';
import { InboxMessage } from '../src/modules/wagering/entities/inbox-message.entity';
import {
  WagerTransaction,
  WagerTransactionStatus,
} from '../src/modules/wagering/entities/wager-transaction.entity';
import { WageringService } from '../src/modules/wagering/services/wagering.service';

describe('WageringService', () => {
  it('creates the inbox entry, debits the wallet, and records the transaction atomically', async () => {
    const persisted: object[] = [];
    let transactionManager: EntityManager | undefined;
    let debitArguments:
      [string, string, number, EntityManager | undefined] | undefined;

    const transactionalEm = {
      create: <T extends object>(entity: new () => T, data: Partial<T>): T =>
        Object.assign(new entity(), data),
      persist: (entity: object) => {
        persisted.push(entity);
      },
      flush: async () => {},
    };

    const em = {
      transactional: async <T>(
        callback: (em: EntityManager) => T | Promise<T>,
      ): Promise<T> => {
        transactionManager = transactionalEm as unknown as EntityManager;
        return callback(transactionManager);
      },
    };

    const walletService = {
      debit: async (
        walletId: string,
        amount: string,
        expectedVersion: number,
        em?: EntityManager,
      ) => {
        debitArguments = [walletId, amount, expectedVersion, em];
        return {
          wallet: Object.assign(new Wallet(), {
            id: walletId,
            balance: '80.00',
          }),
          balanceBefore: '100.00',
        };
      },
    };

    const service = new WageringService(
      em as unknown as EntityManager,
      walletService as unknown as WalletService,
    );

    const transaction = await service.processTransaction({
      walletId: '00000000-0000-4000-8000-000000000001',
      providerId: 'provider-1',
      externalTransactionId: 'external-1',
      idempotencyKey: 'key-1',
      amount: '20.00',
      expectedVersion: 4,
    });

    expect(persisted).toHaveLength(3);
    expect(persisted[0]).toBeInstanceOf(InboxMessage);
    expect((persisted[0] as InboxMessage).idempotencyKey).toBe('key-1');
    expect(persisted[1]).toBeInstanceOf(WagerTransaction);
    expect(transaction.status).toBe(WagerTransactionStatus.PROCESSED);
    expect(persisted[2]).toBeInstanceOf(WalletLedgerEntry);
    expect(persisted[2]).toMatchObject({
      direction: LedgerDirection.DEBIT,
      amount: '20.00',
      balanceBefore: '100.00',
      balanceAfter: '80.00',
    });
    expect(debitArguments).toEqual([
      '00000000-0000-4000-8000-000000000001',
      '20.00',
      4,
      transactionManager,
    ]);
    expect((persisted[0] as InboxMessage).processedAt).toBeInstanceOf(Date);
  });

  it('propagates a duplicate inbox key error without debiting', async () => {
    let debitCalled = false;
    const duplicateKeyError = new UniqueConstraintViolationException(
      new Error('duplicate idempotency key'),
    );

    const transactionalEm = {
      create: <T extends object>(entity: new () => T, data: Partial<T>): T =>
        Object.assign(new entity(), data),
      persist: () => {},
      flush: async () => {
        throw duplicateKeyError;
      },
    };

    const em = {
      transactional: async <T>(
        callback: (em: EntityManager) => T | Promise<T>,
      ): Promise<T> => callback(transactionalEm as unknown as EntityManager),
    };

    const walletService = {
      debit: async () => {
        debitCalled = true;
      },
    };

    const service = new WageringService(
      em as unknown as EntityManager,
      walletService as unknown as WalletService,
    );

    await expect(
      service.processTransaction({
        walletId: '00000000-0000-4000-8000-000000000001',
        providerId: 'provider-1',
        externalTransactionId: 'external-1',
        idempotencyKey: 'key-1',
        amount: '20.00',
        expectedVersion: 4,
      }),
    ).rejects.toBeInstanceOf(UniqueConstraintViolationException);
    expect(debitCalled).toBe(false);
  });

  it('propagates non-unique errors from the inbox flush', async () => {
    const flushError = new Error('database connection failed');

    const transactionalEm = {
      create: <T extends object>(entity: new () => T, data: Partial<T>): T =>
        Object.assign(new entity(), data),
      persist: () => {},
      flush: async () => {
        throw flushError;
      },
    };

    const em = {
      transactional: async <T>(
        callback: (em: EntityManager) => T | Promise<T>,
      ): Promise<T> => callback(transactionalEm as unknown as EntityManager),
    };

    const walletService = { debit: async () => {} };
    const service = new WageringService(
      em as unknown as EntityManager,
      walletService as unknown as WalletService,
    );

    await expect(
      service.processTransaction({
        walletId: '00000000-0000-4000-8000-000000000001',
        providerId: 'provider-1',
        externalTransactionId: 'external-1',
        idempotencyKey: 'key-1',
        amount: '20.00',
        expectedVersion: 4,
      }),
    ).rejects.toBe(flushError);
  });
});
