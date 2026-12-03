import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'bun:test';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { INestApplication } from '@nestjs/common';
import { WalletController } from './wallet.controller';
import { Wallet } from '../entities/wallet.entity';
import { WalletService } from '../services/wallet.service';

describe('WalletController', () => {
  it('creates wallets and returns them by UUID', async () => {
    const wallet = Object.assign(new Wallet(), {
      playerId: 'player-1',
      balance: '100.00',
    });
    const service = {
      create: async () => wallet,
      findById: async () => wallet,
      findLedger: async () => ({
        items: [],
        nextCursor: null,
      }),
    };
    const moduleRef = await Test.createTestingModule({
      controllers: [WalletController],
      providers: [{ provide: WalletService, useValue: service }],
    }).compile();
    const app: INestApplication<App> = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ transform: true, whitelist: true }),
    );
    await app.init();

    try {
      await request(app.getHttpServer())
        .post('/wallets')
        .send({ playerId: 'player-1', initialBalance: '100.00' })
        .expect(201)
        .expect(({ body }) => {
          expect(body.id).toBe(wallet.id);
          expect(body.balance).toBe('100.00');
        });

      await request(app.getHttpServer())
        .get(`/wallets/${wallet.id}`)
        .expect(200)
        .expect(({ body }) => {
          expect(body.id).toBe(wallet.id);
        });

      await request(app.getHttpServer())
        .get(`/wallets/${wallet.id}/ledger?limit=1`)
        .expect(200)
        .expect(({ body }) => {
          expect(body.items).toEqual([]);
          expect(body.nextCursor).toBeNull();
        });
    } finally {
      await app.close();
    }
  });
});
