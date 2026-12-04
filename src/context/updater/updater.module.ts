import { Module } from '@nestjs/common';
import { AndroidUpdateService } from './application/android-update.service';
import { UpdaterService } from './application/updater.service';
import { AndroidUpdateController } from './infrastructure/adapters/controllers/android-update.controller';
import { UpdaterController } from './infrastructure/adapters/controllers/updater.controller';

@Module({
  controllers: [UpdaterController, AndroidUpdateController],
  providers: [UpdaterService, AndroidUpdateService],
})
export class UpdaterModule {}
