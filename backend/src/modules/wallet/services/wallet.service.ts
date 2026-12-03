import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager, FilterQuery, QueryOrder } from '@mikro-orm/core';
import { Money } from '../../money/money';
import {
  WagerTransaction,
  WagerTransactionKind,
  WagerTransactionStatus,
} from '../../wagering/entities/wager-transaction.entity';
import {
  LedgerDirection,
  WalletLedgerEntry,
} from '../entities/wallet-ledger-entry.entity';
import { Wallet } from '../entities/wallet.entity';

export type WalletDebitResult = {
  wallet: Wallet;
  balanceBefore: string;
};

@Injectable()
export class WalletService {
  constructor(private readonly em: EntityManager) {}

  async create(playerId: string, initialBalance: string): Promise<Wallet> {
    const balance = new Money(initialBalance);

    if (balance.isNegative()) {
      throw new BadRequestException('Initial balance cannot be negative.');
    }

    return this.em.transactional(async (em) => {
      const wallet = em.create(Wallet, {
        playerId,
        balance: balance.toString(),
      });
      em.persist(wallet);

      if (!balance.equals(new Money('0'))) {
        const transaction = em.create(WagerTransaction, {
          walletId: wallet.id,
          providerId: 'internal',
          externalTransactionId: wallet.id,
          idempotencyKey: `opening:${wallet.id}`,
          amount: balance.toString(),
          kind: WagerTransactionKind.OPENING,
          status: WagerTransactionStatus.PROCESSED,
        });
        em.persist(transaction);

        const ledgerEntry = em.create(WalletLedgerEntry, {
          wallet,
          transaction,
          direction: LedgerDirection.CREDIT,
          amount: balance.toString(),
          balanceBefore: '0.00',
          balanceAfter: balance.toString(),
        });
        em.persist(ledgerEntry);
      }

      return wallet;
    });
  }

  async findById(id: string): Promise<Wallet> {
    const wallet = await this.em.findOne(Wallet, { id });

    if (!wallet) {
      throw new NotFoundException(`Wallet ${id} was not found.`);
    }

    return wallet;
  }

  async findLedger(
    walletId: string,
    limit = 50,
    cursor?: string,
  ): Promise<{
    items: {
      id: string;
      transactionId: string;
      direction: LedgerDirection;
      amount: string;
      balanceBefore: string;
      balanceAfter: string;
      createdAt: Date;
    }[];
    nextCursor: string | null;
  }> {
    await this.findById(walletId);

    const position = cursor ? this.decodeLedgerCursor(cursor) : undefined;
    const where: FilterQuery<WalletLedgerEntry> = position
      ? {
          wallet: walletId,
          $or: [
            { createdAt: { $lt: position.createdAt } },
            {
              createdAt: position.createdAt,
              id: { $lt: position.id },
            },
          ],
        }
      : { wallet: walletId };
    const rows = await this.em.find(WalletLedgerEntry, where, {
      orderBy: {
        createdAt: QueryOrder.DESC,
        id: QueryOrder.DESC,
      },
      limit: limit + 1,
    });
    const hasMore = rows.length > limit;
    const entries = rows.slice(0, limit);
    const lastEntry = entries[entries.length - 1];

    return {
      items: entries.map((entry) => ({
        id: entry.id,
        transactionId: entry.transaction.id,
        direction: entry.direction,
        amount: entry.amount,
        balanceBefore: entry.balanceBefore,
        balanceAfter: entry.balanceAfter,
        createdAt: entry.createdAt,
      })),
      nextCursor:
        hasMore && lastEntry
          ? Buffer.from(
              `${lastEntry.createdAt.toISOString()}|${lastEntry.id}`,
            ).toString('base64url')
          : null,
    };
  }

  debit(
    walletId: string,
    amountValue: string,
    expectedVersion: number,
    em?: EntityManager,
  ): Promise<WalletDebitResult> {
    // O em permite usar a mesma transação.
    const amount = new Money(amountValue);

    if (amount.isNegative() || amount.equals(new Money('0'))) {
      throw new BadRequestException('Debit amount must be greater than zero.');
    }

    const runDebit = (manager: EntityManager): Promise<WalletDebitResult> =>
      this.doDebit(manager, walletId, amount, expectedVersion);

    return em ? runDebit(em) : this.em.transactional(runDebit);
  }

  private async doDebit(
    em: EntityManager,
    walletId: string,
    amount: Money,
    expectedVersion: number,
  ): Promise<WalletDebitResult> {
    const wallet = await em
      .getRepository(Wallet)
      .findWithLock(walletId, expectedVersion);

    if (!wallet) {
      throw new NotFoundException(`Wallet ${walletId} was not found.`);
    }

    const balanceBefore = wallet.balance;
    const updatedBalance = new Money(balanceBefore).subtract(amount);

    if (updatedBalance.isNegative()) {
      throw new BadRequestException('Insufficient wallet balance.');
    }

    wallet.balance = updatedBalance.toString();

    return { wallet, balanceBefore };
  }

  private decodeLedgerCursor(cursor: string): {
    createdAt: Date;
    id: string;
  } {
    const value = Buffer.from(cursor, 'base64url').toString('utf8');
    const separator = value.indexOf('|');
    const createdAt = new Date(value.slice(0, separator));
    const id = value.slice(separator + 1);

    if (
      separator < 0 ||
      Number.isNaN(createdAt.getTime()) ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        id,
      )
    ) {
      throw new BadRequestException('Invalid ledger cursor.');
    }

    return { createdAt, id };
  }
}
