import { Controller, Get } from '@nestjs/common';
import { EntityManager } from '@mikro-orm/core';
import {
  HealthCheck,
  HealthCheckError,
  HealthCheckService,
} from '@nestjs/terminus';

@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly em: EntityManager,
  ) {}

  @Get('live')
  @HealthCheck()
  live() {
    return this.health.check([
      () => Promise.resolve({ api: { status: 'up' as const } }),
    ]);
  }

  @Get('ready')
  @HealthCheck()
  ready() {
    return this.health.check([async () => {
      try {
        await this.em.getConnection().execute('select 1');
        return { postgres: { status: 'up' as const } };
      } catch {
        throw new HealthCheckError('Database readiness check failed', {
          postgres: { status: 'down' },
        });
      }
    }]);
  }
}
