import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  Post,
  UseFilters,
} from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { UniqueConstraintConflictFilter } from './unique-constraint-conflict.filter';
import { ProcessTransactionBodyDto } from '../dtos/process-transaction.dto';
import { WagerTransaction } from '../entities/wager-transaction.entity';
import { WageringService } from '../services/wagering.service';

@Controller('wagering')
@ApiTags('wagering')
@UseFilters(UniqueConstraintConflictFilter)
export class WageringController {
  constructor(private readonly wageringService: WageringService) {}

  @Post('transactions')
  @ApiHeader({
    name: 'Idempotency-Key',
    description: 'Unique key used to prevent duplicate transaction processing.',
    required: true,
    example: 'request-key-123',
  })
  processTransaction(
    @Body() dto: ProcessTransactionBodyDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ): Promise<WagerTransaction> {
    if (
      typeof idempotencyKey !== 'string' ||
      idempotencyKey.trim().length === 0 ||
      idempotencyKey.length > 255
    ) {
      throw new BadRequestException(
        'The Idempotency-Key header is required and must be at most 255 characters.',
      );
    }

    return this.wageringService.processTransaction({
      ...dto,
      idempotencyKey: idempotencyKey.trim(),
    });
  }
}
