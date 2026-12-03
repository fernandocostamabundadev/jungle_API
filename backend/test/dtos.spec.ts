import { validate } from 'class-validator';
import { describe, expect, it } from 'bun:test';
import { CreateWalletDto } from '../src/modules/wallet/dtos/create-wallet.dto';
import { ProcessTransactionDto } from '../src/modules/wagering/dtos/process-transaction.dto';

describe('Request DTO validation', () => {
  it('accepts a valid wallet creation request and rejects invalid balances', async () => {
    const validDto = Object.assign(new CreateWalletDto(), {
      playerId: 'player-1',
      initialBalance: '100.00',
    });
    const invalidDto = Object.assign(new CreateWalletDto(), {
      playerId: '',
      initialBalance: '-1.001',
    });

    expect(await validate(validDto)).toHaveLength(0);
    expect(await validate(invalidDto)).not.toHaveLength(0);
  });

  it('validates wagering identifiers, positive decimal amount and version', async () => {
    const validDto = Object.assign(new ProcessTransactionDto(), {
      walletId: '00000000-0000-4000-8000-000000000001',
      providerId: 'provider-1',
      externalTransactionId: 'external-1',
      idempotencyKey: 'key-1',
      amount: '0.01',
      expectedVersion: 1,
    });
    const invalidDto = Object.assign(new ProcessTransactionDto(), {
      walletId: 'not-a-uuid',
      providerId: '',
      externalTransactionId: '',
      idempotencyKey: '',
      amount: '0.00',
      expectedVersion: 0,
    });

    expect(await validate(validDto)).toHaveLength(0);
    expect(await validate(invalidDto)).not.toHaveLength(0);
  });
});
