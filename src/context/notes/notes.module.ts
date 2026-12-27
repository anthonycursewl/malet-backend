import { Module } from '@nestjs/common';
import { PrismaModule } from 'src/prisma.module';
import { FileStorageModule } from 'src/shared/infrastructure/file-storage/file-storage.module';
import { ImageProcessingModule } from 'src/shared/infrastructure/image-processing/image-processing.module';
import { NotesController } from './infrastructure/adapters/controllers/notes.controller';
import { NoteShareController } from './infrastructure/adapters/controllers/note-share.controller';
import { PrivateNotesController } from './infrastructure/adapters/controllers/private-notes.controller';
import { PublicNotesController } from './infrastructure/adapters/controllers/public-notes.controller';
import { NoteAnalyticsController } from './infrastructure/adapters/controllers/note-analytics.controller';
import { PublicNoteAnalyticsController } from './infrastructure/adapters/controllers/public-note-analytics.controller';
import { NOTE_REPOSITORY_PORT } from './domain/ports/out/note.repository';
import { NOTE_SHARE_REPOSITORY_PORT } from './domain/ports/out/note-share.repository';
import { NOTES_USECASE } from './domain/ports/in/notes.usecase';
import { NOTE_SHARE_USECASE } from './domain/ports/in/note-share.usecase';
import { NOTE_ANALYTICS_REPOSITORY_PORT } from './domain/ports/out/note-analytics.repository';
import { NOTE_ANALYTICS_USECASE } from './domain/ports/in/note-analytics.usecase';
import { NOTE_RISK_REPOSITORY_PORT } from './domain/ports/out/note-risk.repository';
import { IP_REPUTATION_PROVIDERS } from './domain/ip-reputation';
import { NoteRepositoryAdapter } from './infrastructure/persistence/note.repository.adapter';
import { NoteShareRepositoryAdapter } from './infrastructure/persistence/note-share.repository.adapter';
import { NoteAnalyticsRepositoryAdapter } from './infrastructure/persistence/note-analytics.repository.adapter';
import { NoteRiskRepositoryAdapter } from './infrastructure/persistence/note-risk.repository.adapter';
import { IpinfoProvider } from './infrastructure/providers/ipinfo.provider';
import { AbuseIpdbProvider } from './infrastructure/providers/abuseipdb.provider';
import { NotesService } from './application/notes.service';
import { NoteShareService } from './application/note-share.service';
import { NoteAnalyticsService } from './application/note-analytics.service';
import { NoteAnalyticsScheduler } from './application/note-analytics.scheduler';
import { NoteTrashScheduler } from './application/note-trash.scheduler';
import { IpReputationService } from './application/ip-reputation.service';
import { NoteRiskService } from './application/note-risk.service';
import { NoteRiskScheduler } from './application/note-risk.scheduler';
import { BlocklistService } from './application/blocklist.service';
import { TurnstileService } from './application/turnstile.service';
import { SafeBrowsingService } from './application/safe-browsing.service';
import { NoteRiskGuard } from './infrastructure/adapters/guards/note-risk.guard';

@Module({
  imports: [PrismaModule, FileStorageModule, ImageProcessingModule],
  controllers: [
    // Antes que `NotesController`: sus rutas estáticas (`share-targets`,
    // `shared-with-me`) deben resolverse antes de `GET /notes/:id`.
    NoteShareController,
    PrivateNotesController,
    NotesController,
    PublicNotesController,
    NoteAnalyticsController,
    PublicNoteAnalyticsController,
  ],
  providers: [
    {
      provide: NOTE_REPOSITORY_PORT,
      useClass: NoteRepositoryAdapter,
    },
    {
      provide: NOTE_SHARE_REPOSITORY_PORT,
      useClass: NoteShareRepositoryAdapter,
    },
    {
      provide: NOTES_USECASE,
      useClass: NotesService,
    },
    {
      provide: NOTE_SHARE_USECASE,
      useClass: NoteShareService,
    },
    {
      provide: NOTE_ANALYTICS_REPOSITORY_PORT,
      useClass: NoteAnalyticsRepositoryAdapter,
    },
    {
      provide: NOTE_ANALYTICS_USECASE,
      useClass: NoteAnalyticsService,
    },
    {
      provide: NOTE_RISK_REPOSITORY_PORT,
      useClass: NoteRiskRepositoryAdapter,
    },
    IpinfoProvider,
    AbuseIpdbProvider,
    {
      provide: IP_REPUTATION_PROVIDERS,
      useFactory: (ipinfo: IpinfoProvider, abuse: AbuseIpdbProvider) => [
        ipinfo,
        abuse,
      ],
      inject: [IpinfoProvider, AbuseIpdbProvider],
    },
    IpReputationService,
    NoteRiskService,
    BlocklistService,
    TurnstileService,
    SafeBrowsingService,
    NoteRiskGuard,
    NoteRiskScheduler,
    NoteAnalyticsScheduler,
    NoteTrashScheduler,
  ],
  exports: [NOTES_USECASE],
})
export class NotesModule {}
