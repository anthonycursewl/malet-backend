import { MiddlewareConsumer, Module, NestModule, Logger } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import Redis from 'ioredis';
import { UserModule } from './context/users/user.module';
import { WalletModule } from './context/wallet/wallet.module';
import { SharedAccountsModule } from './context/shared-accounts/shared-accounts.module';
import { CommonModule } from './shared/common/common.module';
import { DebugModule } from './debug/debug.module';
import { FileStorageModule } from './shared/infrastructure/file-storage/file-storage.module';
import { EmailModule } from './shared/infrastructure/email/email.module';
import { BotBlockerMiddleware } from './shared/common/middleware/bot-blocker.middleware';
import { ThrottlerBehindProxyGuard } from './shared/common/guards/throttler-behind-proxy.guard';
import { TagErrorLoggerFilter } from './shared/common/filters/tag-error-logger.filter';
import { AuthorizationModule } from './shared/infrastructure/authorization/authorization.module';
import { GarzonModule } from './context/garzon/garzon.module';
import { SyncModule } from './context/sync/sync.module';
import { TaskitiModule } from './context/taskiti/taskiti.module';
import { UpdaterModule } from './context/updater/updater.module';
import { SalesModule } from './context/sales/sales.module';
import { CreditModule } from './context/credit/credit.module';
import { ModulesModule } from './context/modules/modules.module';
import { NotesModule } from './context/notes/notes.module';
import { SubscriptionsModule } from './context/subscriptions/subscriptions.module';
import { ApiTokensModule } from './context/api-tokens/api-tokens.module';
import { AiModule } from './context/ai/ai.module';
import { ApiTokenGuard } from './auth/guards/api-token.guard';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    ThrottlerModule.forRootAsync({
      useFactory: () => {
        const throttlers = [
          {
            name: 'short',
            ttl: 1000,
            limit: 60,
          },
          {
            name: 'medium',
            ttl: 10000,
            limit: 120,
          },
          {
            name: 'long',
            ttl: 60000,
            limit: 300,
          },
          // Nombre que usan los decoradores @Throttle existentes. Sin esta
          // entrada, el guard ignora los límites específicos.
          {
            name: 'default',
            ttl: 60000,
            limit: 300,
          },
        ];

        const rawUrl = process.env.REDIS_URL?.trim();
        if (!rawUrl) return { throttlers };

        // Upstash exige TLS; aceptar también la forma `redis://` evita que
        // una URL copiada del dashboard se conecte en claro y falle.
        const redisUrl =
          rawUrl.startsWith('redis://') && rawUrl.includes('.upstash.io')
            ? rawUrl.replace(/^redis:/i, 'rediss:')
            : rawUrl;

        const logger = new Logger('RateLimiterRedis');
        const client = new Redis(redisUrl, {
          maxRetriesPerRequest: 1,
          connectTimeout: 5_000,
          lazyConnect: false,
        });
        client.on('error', (error) => {
          logger.warn(`Redis throttler error: ${error.message}`);
        });

        return {
          throttlers,
          storage: new ThrottlerStorageRedisService(client),
        };
      },
    }),
    CommonModule,
    FileStorageModule,
    EmailModule,
    AuthorizationModule,
    UserModule,
    WalletModule,
    SharedAccountsModule,
    DebugModule,
    GarzonModule,
    SyncModule,
    TaskitiModule,
    UpdaterModule,
    SalesModule,
    CreditModule,
    ModulesModule,
    NotesModule,
    SubscriptionsModule,
    ApiTokensModule,
    AiModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerBehindProxyGuard,
    },
    {
      provide: APP_GUARD,
      useClass: ApiTokenGuard,
    },
    {
      provide: APP_FILTER,
      useClass: TagErrorLoggerFilter,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer
      .apply(BotBlockerMiddleware)
      .exclude('releases/(.*)')
      .forRoutes('*');
  }
}
