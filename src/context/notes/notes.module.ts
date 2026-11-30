import { Module } from '@nestjs/common';
import { PrismaModule } from 'src/prisma.module';
import { FileStorageModule } from 'src/shared/infrastructure/file-storage/file-storage.module';
import { ImageProcessingModule } from 'src/shared/infrastructure/image-processing/image-processing.module';
import { NotesController } from './infrastructure/adapters/controllers/notes.controller';
import { PublicNotesController } from './infrastructure/adapters/controllers/public-notes.controller';
import { NoteAnalyticsController } from './infrastructure/adapters/controllers/note-analytics.controller';
import { PublicNoteAnalyticsController } from './infrastructure/adapters/controllers/public-note-analytics.controller';
import { NOTE_REPOSITORY_PORT } from './domain/ports/out/note.repository';
import { NOTES_USECASE } from './domain/ports/in/notes.usecase';
import { NOTE_ANALYTICS_REPOSITORY_PORT } from './domain/ports/out/note-analytics.repository';
import { NOTE_ANALYTICS_USECASE } from './domain/ports/in/note-analytics.usecase';
import { NoteRepositoryAdapter } from './infrastructure/persistence/note.repository.adapter';
import { NoteAnalyticsRepositoryAdapter } from './infrastructure/persistence/note-analytics.repository.adapter';
import { NotesService } from './application/notes.service';
import { NoteAnalyticsService } from './application/note-analytics.service';
import { NoteAnalyticsScheduler } from './application/note-analytics.scheduler';

@Module({
  imports: [PrismaModule, FileStorageModule, ImageProcessingModule],
  controllers: [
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
      provide: NOTES_USECASE,
      useClass: NotesService,
    },
    {
      provide: NOTE_ANALYTICS_REPOSITORY_PORT,
      useClass: NoteAnalyticsRepositoryAdapter,
    },
    {
      provide: NOTE_ANALYTICS_USECASE,
      useClass: NoteAnalyticsService,
    },
    NoteAnalyticsScheduler,
  ],
})
export class NotesModule {}
