import { Module } from '@nestjs/common';
import { PrismaModule } from 'src/prisma.module';
import { FileStorageModule } from 'src/shared/infrastructure/file-storage/file-storage.module';
import { ImageProcessingModule } from 'src/shared/infrastructure/image-processing/image-processing.module';
import { SubscriptionsController } from './infrastructure/adapters/controllers/subscriptions.controller';
import { SubscriptionRepositoryAdapter } from './infrastructure/persistence/subscription.repository.adapter';
import { SubscriptionsService } from './application/subscriptions.service';
import { SUBSCRIPTION_REPOSITORY_PORT } from './domain/ports/out/subscription.repository';
import { SUBSCRIPTIONS_USECASE } from './domain/ports/in/subscriptions.usecase';

@Module({
  imports: [PrismaModule, FileStorageModule, ImageProcessingModule],
  controllers: [SubscriptionsController],
  providers: [
    {
      provide: SUBSCRIPTION_REPOSITORY_PORT,
      useClass: SubscriptionRepositoryAdapter,
    },
    {
      provide: SUBSCRIPTIONS_USECASE,
      useClass: SubscriptionsService,
    },
  ],
  exports: [SUBSCRIPTIONS_USECASE],
})
export class SubscriptionsModule {}
