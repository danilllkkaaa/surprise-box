import { Global, Module } from '@nestjs/common';
import { MoyskladClient } from './moysklad.client';
import { TokenBucket } from './token-bucket';

@Global()
@Module({
  providers: [MoyskladClient, TokenBucket],
  exports: [MoyskladClient],
})
export class MoyskladModule {}
