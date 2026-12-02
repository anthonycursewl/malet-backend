import { Module } from '@nestjs/common';
import { PrismaModule } from 'src/prisma.module';
import { ApiTokenService } from './application/api-token.service';
import { ApiTokensController } from './infrastructure/adapters/controllers/api-tokens.controller';

@Module({
  imports: [PrismaModule],
  controllers: [ApiTokensController],
  providers: [ApiTokenService],
  exports: [ApiTokenService],
})
export class ApiTokensModule {}
