import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CreateWalletDto } from '../dtos/create-wallet.dto';
import { WalletLedgerQueryDto } from '../dtos/wallet-ledger-query.dto';
import { Wallet } from '../entities/wallet.entity';
import { WalletService } from '../services/wallet.service';

@Controller('wallets')
@ApiTags('wallets')
export class WalletController {
  constructor(private readonly walletService: WalletService) {}

  @Post()
  create(@Body() dto: CreateWalletDto): Promise<Wallet> {
    return this.walletService.create(dto.playerId, dto.initialBalance);
  }

  @Get(':id')
  findOne(@Param('id', new ParseUUIDPipe()) id: string): Promise<Wallet> {
    return this.walletService.findById(id);
  }

  @Get(':id/ledger')
  findLedger(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query() query: WalletLedgerQueryDto,
  ) {
    return this.walletService.findLedger(id, query.limit, query.cursor);
  }
}
