import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { v4 as uuid } from 'uuid';
import { Request } from 'express';

@Injectable()
export class TraceIdInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<Request & { traceId?: string }>();
    const incoming = (req.headers['x-trace-id'] as string | undefined) ?? null;
    req.traceId = incoming ?? uuid();
    const res = context.switchToHttp().getResponse();
    res.setHeader('x-trace-id', req.traceId);
    return next.handle();
  }
}
