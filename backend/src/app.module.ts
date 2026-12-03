import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { LoggerModule } from 'nestjs-pino';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { HealthModule } from './modules/health/health.module';
import { WalletModule } from './modules/wallet/wallet.module';
import { WageringModule } from './modules/wagering/wagering.module';
import mikroOrmConfig from './shared/config/mikro-orm.config';

function generateCorrelationId(
  request: IncomingMessage,
  response: ServerResponse,
): string {
  const providedId = request.headers['x-correlation-id'];
  const correlationId =
    typeof providedId === 'string' &&
    /^[A-Za-z0-9._-]{1,128}$/.test(providedId)
      ? providedId
      : randomUUID();

  response.setHeader('x-correlation-id', correlationId);

  return correlationId;
}

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env.LOG_LEVEL ?? 'info',
        genReqId: generateCorrelationId,
        customProps: (request) => ({
          correlationId: request.id,
        }),
      },
    }),
    MikroOrmModule.forRoot(mikroOrmConfig),
    HealthModule,
    WalletModule,
    WageringModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
