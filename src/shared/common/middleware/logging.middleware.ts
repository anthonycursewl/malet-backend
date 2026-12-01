import { Injectable, NestMiddleware, Logger } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';

const SENSITIVE_FIELDS = [
  'password',
  'token',
  'access_token',
  'refresh_token',
  'idToken',
  'secret',
  'api_key',
  'apiKey',
  'smtp_password',
  'SMTP_PASSWORD',
  // Datos personales o contenido que no debe quedar en logs.
  'content',
  'title',
  'body',
  'visitorid',
  'visitor_id',
  'sessionid',
  'session_id',
  'referrer',
  'ip',
  'label',
  'target',
  'email',
  'phone',
  'address',
];

const isProduction = () => process.env.NODE_ENV === 'production';
const logBodies = () =>
  !isProduction() && process.env.LOG_REQUEST_BODIES === 'true';
const logPii = () => !isProduction() || process.env.LOG_HTTP_PII === 'true';

function sanitizeBody(body: any): any {
  if (!body || typeof body !== 'object') return body;
  const sanitized = { ...body };
  for (const key of Object.keys(sanitized)) {
    if (
      SENSITIVE_FIELDS.some((f) => key.toLowerCase().includes(f.toLowerCase()))
    ) {
      sanitized[key] = '[REDACTED]';
    }
  }
  return sanitized;
}

@Injectable()
export class LoggingMiddleware implements NestMiddleware {
  private logger = new Logger('HTTP');

  use(req: Request, res: Response, next: NextFunction) {
    const { method } = req;
    // `req.path` no incluye query: evita guardar búsquedas o tokens.
    const path = req.path || req.url;
    const startTime = Date.now();

    const requestMeta = logPii()
      ? ` - IP: ${req.ip} - User-Agent: ${req.get('user-agent') || ''}`
      : '';
    this.logger.log(`${method} ${path}${requestMeta}`);

    if (
      logBodies() &&
      ['POST', 'PUT', 'PATCH'].includes(method) &&
      Object.keys(req.body ?? {}).length > 0
    ) {
      this.logger.debug(
        'Request Body: ' + JSON.stringify(sanitizeBody(req.body), null, 2),
      );
    }

    if (!isProduction() && Object.keys(req.query).length > 0) {
      this.logger.debug('Query: ' + JSON.stringify(req.query, null, 2));
    }

    if (!isProduction() && Object.keys(req.params).length > 0) {
      this.logger.debug('Params: ' + JSON.stringify(req.params, null, 2));
    }

    res.on('finish', () => {
      const { statusCode } = res;
      const contentLength = res.get('content-length') || 0;
      const responseTime = Date.now() - startTime;

      this.logger.log(
        `${method} ${path} - ${statusCode} - ${contentLength}b - ${responseTime}ms`,
      );
    });

    next();
  }
}
