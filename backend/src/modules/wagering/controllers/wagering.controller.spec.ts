import { ValidationPipe } from '@nestjs/common';
import { UniqueConstraintViolationException } from '@mikro-orm/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'bun:test';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { INestApplication } from '@nestjs/common';
import { WagerTransactionStatus } from '../entities/wager-transaction.entity';
import { WageringService } from '../services/wagering.service';
import { WageringController } from './wagering.controller';

describe('WageringController', () => {
  it('passes the Idempotency-Key header and validated body to the service', async () => {
    let receivedDto: Record<string, unknown> | undefined;
    const service = {
      processTransaction: async (dto: Record<string, unknown>) => {
        receivedDto = dto;
        return { ...dto, status: WagerTransactionStatus.PROCESSED };
      },
    };
    const moduleRef = await Test.createTestingModule({
      controllers: [WageringController],
      providers: [{ provide: WageringService, useValue: service }],
    }).compile();
    const app: INestApplication<App> = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true }));
    await app.init();

    try {
      const swaggerDocument = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().setTitle('Test API').setVersion('1.0').build(),
      );
      const operation =
        swaggerDocument.paths['/wagering/transactions']?.post;
      const schemas = swaggerDocument.components?.schemas;

      expect(operation?.parameters).toContainEqual(
        expect.objectContaining({
          name: 'Idempotency-Key',
          in: 'header',
          required: true,
        }),
      );
      expect(schemas?.ProcessTransactionBodyDto).toMatchObject({
        properties: {
          walletId: { format: 'uuid' },
          amount: { type: 'string' },
          expectedVersion: { type: 'number' },
        },
      });

      await request(app.getHttpServer())
        .post('/wagering/transactions')
        .set('Idempotency-Key', 'request-key-1')
        .send({
          walletId: '00000000-0000-4000-8000-000000000001',
          providerId: 'provider-1',
          externalTransactionId: 'external-1',
          amount: '10.00',
          expectedVersion: 1,
        })
        .expect(201)
        .expect(({ body }) => {
          expect(body.idempotencyKey).toBe('request-key-1');
          expect(body.status).toBe(WagerTransactionStatus.PROCESSED);
        });

      expect(receivedDto?.idempotencyKey).toBe('request-key-1');

      await request(app.getHttpServer())
        .post('/wagering/transactions')
        .send({
          walletId: '00000000-0000-4000-8000-000000000001',
          providerId: 'provider-1',
          externalTransactionId: 'external-2',
          amount: '10.00',
          expectedVersion: 1,
        })
        .expect(400);
    } finally {
      await app.close();
    }
  });

  it('returns a conflict when the idempotency key already exists', async () => {
    const service = {
      processTransaction: async () => {
        throw new UniqueConstraintViolationException(
          new Error('duplicate idempotency key'),
        );
      },
    };
    const moduleRef = await Test.createTestingModule({
      controllers: [WageringController],
      providers: [{ provide: WageringService, useValue: service }],
    }).compile();
    const app: INestApplication<App> = moduleRef.createNestApplication();
    await app.init();

    try {
      await request(app.getHttpServer())
        .post('/wagering/transactions')
        .set('Idempotency-Key', 'duplicate-key')
        .send({
          walletId: '00000000-0000-4000-8000-000000000001',
          providerId: 'provider-1',
          externalTransactionId: 'external-1',
          amount: '10.00',
          expectedVersion: 1,
        })
        .expect(409)
        .expect(({ body }) => {
          expect(body).toMatchObject({
            statusCode: 409,
            message: 'This idempotency key has already been processed.',
            error: 'Conflict',
          });
        });
    } finally {
      await app.close();
    }
  });
});
