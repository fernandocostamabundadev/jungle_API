import { randomUUID } from 'node:crypto';
import { UniqueConstraintViolationException } from '@mikro-orm/core';
import { MikroORM } from '@mikro-orm/postgresql';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import mikroOrmConfig from '../../shared/config/mikro-orm.config';
import { Wallet } from '../wallet/entities/wallet.entity';
import {
  LedgerDirection,
  WalletLedgerEntry,
} from '../wallet/entities/wallet-ledger-entry.entity';
import { WalletService } from '../wallet/services/wallet.service';
import {
  WagerTransaction,
  WagerTransactionKind,
  WagerTransactionStatus,
} from './entities/wager-transaction.entity';
import { WageringService } from './services/wagering.service';

type WageringTestContext = {
  orm: MikroORM;
  walletService: WalletService;
  wageringService: WageringService;
  wallet?: Wallet;
  walletsToCleanup: Wallet[];
};

describe('WageringService concurrency', () => {
  let context: WageringTestContext | undefined;

  beforeAll(async () => {
    const orm = await MikroORM.init(mikroOrmConfig);
    const em = orm.em.fork();
    const walletService = new WalletService(em);
    context = {
      orm,
      walletService,
      wageringService: new WageringService(em, walletService),
      walletsToCleanup: [],
    };
    context.wallet = await walletService.create(
      `concurrency-${randomUUID()}`,
      '100.00',
    );
    context.walletsToCleanup.push(context.wallet);
  });

  afterAll(async () => {
    if (!context) {
      return;
    }

    const em = context.orm.em.fork();
    const walletIds = context.walletsToCleanup.map(({ id }) => id);
    if (walletIds.length > 0) {
      await em
        .getConnection()
        .execute(
          `alter table wallet_ledger_entries disable trigger wallet_ledger_entries_immutable`,
        );
      try {
        await em.nativeDelete(WalletLedgerEntry, {
          wallet: { $in: walletIds },
        });
        await em.nativeDelete(WagerTransaction, {
          walletId: { $in: walletIds },
        });
        await em.nativeDelete(Wallet, { id: { $in: walletIds } });
      } finally {
        await em
          .getConnection()
          .execute(
            `alter table wallet_ledger_entries enable trigger wallet_ledger_entries_immutable`,
          );
      }
    }

    await context.orm.close(true);
  });

  it('processes only one of two concurrent debits that exceed the available balance', async () => {
    const testContext = context;
    if (!testContext?.wallet) {
      throw new Error('Test database setup did not initialize.');
    }
    const { orm, wallet, walletService, wageringService } = testContext;
    const idempotencyKeys = [randomUUID(), randomUUID()];

    const results = await Promise.all(
      idempotencyKeys.map((idempotencyKey, index) =>
        wageringService.processTransaction({
          walletId: wallet.id,
          providerId: 'concurrency-test',
          externalTransactionId: `external-${index}-${idempotencyKey}`,
          idempotencyKey,
          amount: '80.00',
          expectedVersion: wallet.version,
        }),
      ),
    );

    expect(results).toContainEqual(
      expect.objectContaining({ status: WagerTransactionStatus.PROCESSED }),
    );
    expect(results).toContainEqual(
      expect.objectContaining({ status: WagerTransactionStatus.REJECTED }),
    );

    const em = orm.em.fork();
    const updatedWallet = await em.findOneOrFail(Wallet, { id: wallet.id });
    const processedDebits = await em.count(WagerTransaction, {
      walletId: wallet.id,
      kind: WagerTransactionKind.BET,
      status: WagerTransactionStatus.PROCESSED,
    });
    const openingEntry = await em.findOneOrFail(WalletLedgerEntry, {
      wallet: wallet.id,
      direction: LedgerDirection.CREDIT,
    });
    const debitEntry = await em.findOneOrFail(WalletLedgerEntry, {
      wallet: wallet.id,
      direction: LedgerDirection.DEBIT,
    });
    const firstPage = await walletService.findLedger(wallet.id, 1);
    const secondPage = await walletService.findLedger(
      wallet.id,
      1,
      firstPage.nextCursor ?? undefined,
    );
    await expect(
      em.nativeUpdate(
        WalletLedgerEntry,
        { id: debitEntry.id },
        { amount: '1.00' },
      ),
    ).rejects.toThrow('Wallet ledger entries are immutable.');
    await expect(
      em.nativeDelete(WalletLedgerEntry, { id: debitEntry.id }),
    ).rejects.toThrow('Wallet ledger entries are immutable.');
    await expect(
      em.getConnection().execute('truncate table wallet_ledger_entries'),
    ).rejects.toThrow('Wallet ledger entries are immutable.');

    expect(updatedWallet.balance).toBe('20.00');
    expect(processedDebits).toBe(1);
    expect(openingEntry).toMatchObject({
      amount: '100.00',
      balanceBefore: '0.00',
      balanceAfter: '100.00',
    });
    expect(debitEntry).toMatchObject({
      amount: '80.00',
      balanceBefore: '100.00',
      balanceAfter: '20.00',
    });
    expect(await em.count(WalletLedgerEntry, { wallet: wallet.id })).toBe(2);
    expect(firstPage.items).toHaveLength(1);
    expect(firstPage.nextCursor).not.toBeNull();
    expect(secondPage.items).toHaveLength(1);
    expect(secondPage.nextCursor).toBeNull();
    expect(secondPage.items[0].id).not.toBe(firstPage.items[0].id);
  });

  it('processes a repeated idempotency key only once across 50 parallel calls', async () => {
    const testContext = context;
    if (!testContext) {
      throw new Error('Test database setup did not initialize.');
    }
    const { orm, walletService, wageringService } = testContext;

    const idempotencyKey = randomUUID();
    const idempotencyWallet = await walletService.create(
      `idempotency-${randomUUID()}`,
      '100.00',
    );
    testContext.walletsToCleanup.push(idempotencyWallet);

    const results = await Promise.allSettled(
      Array.from({ length: 50 }, () =>
        wageringService.processTransaction({
          walletId: idempotencyWallet.id,
          providerId: 'idempotency-test',
          externalTransactionId: `external-${idempotencyKey}`,
          idempotencyKey,
          amount: '10.00',
          expectedVersion: idempotencyWallet.version,
        }),
      ),
    );

    expect(
      results.filter(
        (result) =>
          result.status === 'fulfilled' &&
          result.value.status === WagerTransactionStatus.PROCESSED,
      ),
    ).toHaveLength(1);
    expect(
      results.filter(
        (result) =>
          result.status === 'rejected' &&
          result.reason instanceof UniqueConstraintViolationException,
      ),
    ).toHaveLength(49);

    const em = orm.em.fork();
    const updatedWallet = await em.findOneOrFail(Wallet, {
      id: idempotencyWallet.id,
    });
    const processedDebits = await em.count(WagerTransaction, {
      walletId: idempotencyWallet.id,
      kind: WagerTransactionKind.BET,
      status: WagerTransactionStatus.PROCESSED,
    });

    expect(updatedWallet.balance).toBe('90.00');
    expect(processedDebits).toBe(1);
    expect(
      await em.count(WalletLedgerEntry, { wallet: idempotencyWallet.id }),
    ).toBe(2);
  });
});
