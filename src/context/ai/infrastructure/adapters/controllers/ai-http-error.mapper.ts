import {
  BadRequestException,
  HttpException,
  HttpStatus,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { AiError } from 'src/context/ai/domain/errors';

/** Traduce errores de dominio del harness a respuestas HTTP estables. */
export function toAiHttpException(error: unknown): HttpException {
  if (!(error instanceof AiError)) {
    return new HttpException(
      {
        code: 'AI_UNAVAILABLE',
        message: 'El servicio de IA no está disponible.',
      },
      HttpStatus.BAD_GATEWAY,
    );
  }

  const body = {
    code: error.code,
    message: error.message,
    ...(error.retryAfterSeconds
      ? { retryAfterSeconds: error.retryAfterSeconds }
      : {}),
  };

  switch (error.code) {
    case 'AI_AUTH_FAILED':
      return new UnauthorizedException(body);
    case 'AI_RATE_LIMIT':
      return new HttpException(body, HttpStatus.TOO_MANY_REQUESTS);
    case 'AI_BAD_REQUEST':
      return new BadRequestException(body);
    case 'AI_NOT_CONFIGURED':
      return new HttpException(body, HttpStatus.PRECONDITION_FAILED);
    case 'AI_RUN_NOT_FOUND':
    case 'AI_APPROVAL_NOT_FOUND':
    case 'AI_CONVERSATION_NOT_FOUND':
      return new NotFoundException(body);
    case 'AI_RUN_STATE':
      return new HttpException(body, HttpStatus.CONFLICT);
    case 'AI_CONTENT_FILTERED':
      return new HttpException(body, 422);
    default:
      return new HttpException(body, HttpStatus.BAD_GATEWAY);
  }
}
