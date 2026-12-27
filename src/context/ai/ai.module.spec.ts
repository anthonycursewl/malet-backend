jest.mock('uuid', () => ({
  v4: jest.fn(() => '00000000-0000-4000-8000-000000000000'),
}));

import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PrismaService } from 'src/prisma.service';
import { AuthorizationModule } from 'src/shared/infrastructure/authorization/authorization.module';
import { EmailModule } from 'src/shared/infrastructure/email/email.module';
import { EMAIL_SERVICE_PORT } from 'src/shared/infrastructure/email/email-service.port';
import { AiModule } from 'src/context/ai/ai.module';
import { HarnessService } from 'src/context/ai/application/harness/harness.service';
import { AI_RUNS_USECASE } from 'src/context/ai/domain/ports/in/ai-runs.usecase';
import { AI_CONVERSATIONS_USECASE } from 'src/context/ai/domain/ports/in/ai-conversations.usecase';
import { AI_RUN_REPOSITORY } from 'src/context/ai/domain/ports/out/ai-run.repository';
import { AI_RUN_MESSAGE_REPOSITORY } from 'src/context/ai/domain/ports/out/ai-run-message.repository';
import { AI_APPROVAL_REPOSITORY } from 'src/context/ai/domain/ports/out/ai-approval.repository';
import { AI_CONVERSATION_REPOSITORY } from 'src/context/ai/domain/ports/out/ai-conversation.repository';
import { AiConversationsController } from 'src/context/ai/infrastructure/adapters/controllers/ai-conversations.controller';

describe('AiModule wiring', () => {
  it('resolves the harness, run use case and repositories without a database', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true }),
        EmailModule,
        AuthorizationModule,
        AiModule,
      ],
    })
      .overrideProvider(PrismaService)
      .useValue({
        $connect: jest.fn(),
        $disconnect: jest.fn(),
      })
      .overrideProvider(EMAIL_SERVICE_PORT)
      .useValue({})
      .compile();

    expect(moduleRef.get(HarnessService)).toBeDefined();
    expect(moduleRef.get(AI_RUNS_USECASE)).toBeDefined();
    expect(moduleRef.get(AI_RUN_REPOSITORY)).toBeDefined();
    expect(moduleRef.get(AI_RUN_MESSAGE_REPOSITORY)).toBeDefined();
    expect(moduleRef.get(AI_APPROVAL_REPOSITORY)).toBeDefined();
    expect(moduleRef.get(AI_CONVERSATIONS_USECASE)).toBeDefined();
    expect(moduleRef.get(AI_CONVERSATION_REPOSITORY)).toBeDefined();
    expect(moduleRef.get(AiConversationsController)).toBeDefined();

    await moduleRef.close();
  });
});
