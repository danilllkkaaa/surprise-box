import { createParamDecorator, ExecutionContext, BadRequestException } from '@nestjs/common';
import { ZodSchema } from 'zod';

interface ZodDecoratorData {
  schema: ZodSchema;
}

/**
 * Validate the request body with the given Zod schema.
 * Usage: @Body() body: Foo  ->  @ZodBody(fooSchema) body: Foo
 */
const zodBodyParam = createParamDecorator(
  (data: ZodDecoratorData, ctx: ExecutionContext) => {
    const req = ctx.switchToHttp().getRequest();
    const parsed = data.schema.safeParse(req.body);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Ошибка валидации',
        details: parsed.error.flatten(),
      });
    }
    return parsed.data;
  },
);

const zodQueryParam = createParamDecorator(
  (data: ZodDecoratorData, ctx: ExecutionContext) => {
    const req = ctx.switchToHttp().getRequest();
    const parsed = data.schema.safeParse(req.query);
    if (!parsed.success) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Некорректные query-параметры',
        details: parsed.error.flatten(),
      });
    }
    return parsed.data;
  },
);

export const ZodBody = (schema: ZodSchema) => zodBodyParam({ schema });

export const ZodQuery = (schema: ZodSchema) => zodQueryParam({ schema });
