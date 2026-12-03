import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpStatus,
} from '@nestjs/common';
import { UniqueConstraintViolationException } from '@mikro-orm/core';

@Catch(UniqueConstraintViolationException)
export class UniqueConstraintConflictFilter implements ExceptionFilter {
  catch(_exception: UniqueConstraintViolationException, host: ArgumentsHost) {
    host
      .switchToHttp()
      .getResponse()
      .status(HttpStatus.CONFLICT)
      .json({
        statusCode: HttpStatus.CONFLICT,
        message: 'This idempotency key has already been processed.',
        error: 'Conflict',
      });
  }
}
