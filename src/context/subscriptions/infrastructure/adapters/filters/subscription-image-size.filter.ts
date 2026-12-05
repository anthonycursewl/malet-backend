import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  PayloadTooLargeException,
} from '@nestjs/common';
import { Response } from 'express';
import { SUBSCRIPTION_ICON_MAX_BYTES } from '../../../domain/constants';

/**
 * Multer convierte `LIMIT_FILE_SIZE` en un 413; el contrato de
 * `POST /subscriptions/icon` responde 400 con el mismo formato que el resto
 * de validaciones del endpoint.
 */
@Catch(PayloadTooLargeException)
export class SubscriptionImageSizeFilter implements ExceptionFilter {
  catch(_exception: PayloadTooLargeException, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const maxMb = SUBSCRIPTION_ICON_MAX_BYTES / (1024 * 1024);

    response.status(400).json({
      statusCode: 400,
      message: `The image must be ${maxMb} MB or smaller`,
      error: 'Bad Request',
    });
  }
}
