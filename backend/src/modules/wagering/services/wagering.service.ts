import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager, OptimisticLockError } from '@mikro-orm/core';
import { WalletService } from '../../wallet/services/wallet.service';
import {
  LedgerDirection,
  WalletLedgerEntry,
} from '../../wallet/entities/wallet-ledger-entry.entity';
import { ProcessTransactionDto } from '../dtos/process-transaction.dto';
import { InboxMessage } from '../entities/inbox-message.entity';
import {
  WagerTransaction,
  WagerTransactionKind,
  WagerTransactionStatus,
} from '../entities/wager-transaction.entity';

@Injectable()
export class WageringService {
  constructor(
    private readonly em: EntityManager,
    private readonly walletService: WalletService,
  ) {}

  async processTransaction(
    dto: ProcessTransactionDto,
  ): Promise<WagerTransaction> {
    try {
      return await this.em.transactional(async (em) => {
        // A chave persistida impede que o mesmo pedido debite duas vezes.
        const inboxMessage = await this.insertInboxMessage(em, dto);

        // A transação mantém o débito e o registo juntos.
        const { wallet, balanceBefore } = await this.walletService.debit(
          dto.walletId,
          dto.amount,
          dto.expectedVersion,
          em,
        );

        // O estado ajuda a identificar se o pedido foi concluído.
        const transaction = em.create(WagerTransaction, {
          walletId: dto.walletId,
          providerId: dto.providerId,
          externalTransactionId: dto.externalTransactionId,
          idempotencyKey: dto.idempotencyKey,
          amount: dto.amount,
          kind: WagerTransactionKind.BET,
          status: WagerTransactionStatus.PROCESSED,
        });
        em.persist(transaction);
        const ledgerEntry = em.create(WalletLedgerEntry, {
          wallet,
          transaction,
          direction: LedgerDirection.DEBIT,
          amount: dto.amount,
          balanceBefore,
          balanceAfter: wallet.balance,
        });
        em.persist(ledgerEntry);
        inboxMessage.processedAt = new Date();

        return transaction;
      });
    } catch (error) {
      if (
        error instanceof BadRequestException ||
        error instanceof OptimisticLockError
      ) {
        // Guardo a recusa depois de a tentativa de débito ser revertida.
        return this.em.transactional(async (em) => {
          const inboxMessage = await this.insertInboxMessage(em, dto);
          const transaction = em.create(WagerTransaction, {
            walletId: dto.walletId,
            providerId: dto.providerId,
            externalTransactionId: dto.externalTransactionId,
            idempotencyKey: dto.idempotencyKey,
            amount: dto.amount,
            kind: WagerTransactionKind.BET,
            status: WagerTransactionStatus.REJECTED,
          });
          em.persist(transaction);
          inboxMessage.processedAt = new Date();

          return transaction;
        });
      }

      throw error;
    }
  }

  private async insertInboxMessage(
    em: EntityManager,
    dto: ProcessTransactionDto,
  ): Promise<InboxMessage> {
    const inboxMessage = em.create(InboxMessage, {
      idempotencyKey: dto.idempotencyKey,
    });
    em.persist(inboxMessage);
    // Gravo a chave antes do débito para detetar duplicados.
    await em.flush();

    return inboxMessage;
  }
}
