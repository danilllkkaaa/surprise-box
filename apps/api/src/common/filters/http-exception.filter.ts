import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { ZodError } from 'zod';

interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
  traceId?: string;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();
    const traceId = (req as Request & { traceId?: string }).traceId;

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let body: ApiErrorBody = {
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
      traceId,
    };

    if (exception instanceof ZodError) {
      status = HttpStatus.BAD_REQUEST;
      body = {
        code: 'VALIDATION_ERROR',
        message: 'Ошибка валидации',
        details: exception.flatten(),
        traceId,
      };
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const resp = exception.getResponse();
      if (typeof resp === 'string') {
        body = { code: exception.name, message: resp, traceId };
      } else if (typeof resp === 'object' && resp !== null) {
        const r = resp as Record<string, unknown>;
        body = {
          code: (r.code as string) ?? exception.name,
          message: (r.message as string) ?? exception.message,
          details: r.details,
          traceId,
        };
      }
    } else if (exception instanceof Error) {
      this.logger.error(`Unhandled: ${exception.message}`, exception.stack);
      body.details = process.env.NODE_ENV === 'production' ? undefined : exception.stack;
    }

    res.status(status).json(body);
  }
}
