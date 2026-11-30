import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  PayloadTooLargeException,
} from '@nestjs/common';
import { Response } from 'express';
import { NOTE_IMAGE_MAX_BYTES } from '../../../domain/constants';

/**
 * Multer convierte `LIMIT_FILE_SIZE` en un 413; el contrato de `POST
 * /notes/images` responde 400 con un mensaje claro, igual que el resto de
 * validaciones del endpoint. Solo se aplica a esa ruta.
 */
@Catch(PayloadTooLargeException)
export class NoteImageSizeFilter implements ExceptionFilter {
  catch(_exception: PayloadTooLargeException, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const maxMb = NOTE_IMAGE_MAX_BYTES / (1024 * 1024);

    response.status(400).json({
      statusCode: 400,
      message: `The image must be ${maxMb} MB or smaller`,
      error: 'Bad Request',
    });
  }
}
