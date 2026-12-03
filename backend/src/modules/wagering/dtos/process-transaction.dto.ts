import { ApiProperty } from '@nestjs/swagger';
import {
  IsInt,
  IsNotEmpty,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

export class ProcessTransactionBodyDto {
  @ApiProperty({
    description: 'UUID of the wallet to debit.',
    format: 'uuid',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsUUID()
  walletId!: string;

  @ApiProperty({ example: 'provider', maxLength: 255 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  providerId!: string;

  @ApiProperty({ example: 'txn-1', maxLength: 255 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  externalTransactionId!: string;

  @ApiProperty({
    description: 'Positive amount with up to two decimal places.',
    example: '25.00',
    pattern: '^(?=.*[1-9])(?:\\d{1,17}(?:\\.\\d{1,2})?|\\.\\d{1,2})$',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^(?=.*[1-9])(?:\d{1,17}(?:\.\d{1,2})?|\.\d{1,2})$/, {
    message: 'amount must be a positive decimal with at most 2 decimal places.',
  })
  amount!: string;

  @ApiProperty({
    description: 'Current optimistic-lock version of the wallet.',
    example: 1,
    minimum: 1,
  })
  @IsInt()
  @Min(1)
  expectedVersion!: number;
}

export class ProcessTransactionDto extends ProcessTransactionBodyDto {
  @ApiProperty({
    description: 'Idempotency key is supplied through the Idempotency-Key header.',
    example: 'key-1',
    maxLength: 255,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  idempotencyKey!: string;
}
