import { Module } from '@nestjs/common';
import { MikroOrmModule } from '@mikro-orm/nestjs';
import { WalletModule } from '../wallet/wallet.module';
import { WageringController } from './controllers/wagering.controller';
import { InboxMessage } from './entities/inbox-message.entity';
import { WagerTransaction } from './entities/wager-transaction.entity';
import { WageringService } from './services/wagering.service';

@Module({
  imports: [
    MikroOrmModule.forFeature([InboxMessage, WagerTransaction]),
    WalletModule,
  ],
  controllers: [WageringController],
  providers: [WageringService],
})
export class WageringModule {}
