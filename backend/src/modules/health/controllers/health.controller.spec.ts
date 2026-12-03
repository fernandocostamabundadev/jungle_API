import { EntityManager } from '@mikro-orm/core';
import { Test } from '@nestjs/testing';
import { TerminusModule } from '@nestjs/terminus';
import { describe, expect, it } from 'bun:test';
import request from 'supertest';
import type { App } from 'supertest/types';
import type { INestApplication } from '@nestjs/common';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('reports liveness independently and readiness based on PostgreSQL', async () => {
    let databaseAvailable = true;
    const em = {
      getConnection: () => ({
        execute: async () => {
          if (!databaseAvailable) {
            throw new Error('Database is unavailable.');
          }
        },
      }),
    };
    const moduleRef = await Test.createTestingModule({
      imports: [TerminusModule.forRoot()],
      controllers: [HealthController],
      providers: [
        {
          provide: EntityManager,
          useValue: em,
        },
      ],
    }).compile();
    const app: INestApplication<App> = moduleRef.createNestApplication();
    await app.init();

    try {
      await request(app.getHttpServer())
        .get('/health/live')
        .expect(200)
        .expect(({ body }) => {
          expect(body.status).toBe('ok');
          expect(body.info.api.status).toBe('up');
        });

      await request(app.getHttpServer())
        .get('/health/ready')
        .expect(200)
        .expect(({ body }) => {
          expect(body.info.postgres.status).toBe('up');
        });

      databaseAvailable = false;

      await request(app.getHttpServer())
        .get('/health/live')
        .expect(200);

      await request(app.getHttpServer())
        .get('/health/ready')
        .expect(503);
    } finally {
      await app.close();
    }
  });
});
