import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

export class CreateWalletDto {
  @ApiProperty({
    description: 'Identifier of the player who owns the wallet.',
    example: 'player-123',
    maxLength: 255,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  playerId!: string;

  @ApiProperty({
    description: 'Initial non-negative balance with up to two decimal places.',
    example: '100.00',
    pattern: '^(?:\\d{1,17}(?:\\.\\d{1,2})?|\\.\\d{1,2})$',
  })
  @IsString()
  @IsNotEmpty()
  @Matches(/^(?:\d{1,17}(?:\.\d{1,2})?|\.\d{1,2})$/, {
    message: 'initialBalance must be a non-negative decimal with at most 2 decimal places.',
  })
  initialBalance!: string;
}
