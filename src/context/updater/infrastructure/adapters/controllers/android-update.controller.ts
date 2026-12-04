import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiKeyGuard } from 'src/auth/guards/api-key.guard';
import { AndroidUpdateService } from '../../../application/android-update.service';
import { UpdateAndroidUpdateDto } from '../../../application/dtos/update-android-update.dto';

@Controller()
export class AndroidUpdateController {
  constructor(private readonly androidUpdateService: AndroidUpdateService) {}

  /** Endpoint público consultado por la app móvil. */
  @Get('app/android/update')
  @Header('Content-Type', 'application/json')
  @Header('Cache-Control', 'no-cache')
  getAndroidUpdate() {
    return this.androidUpdateService.getManifest();
  }

  /** Publicación del manifest desde el panel/CI. */
  @Put('updates/android')
  @UseGuards(ApiKeyGuard)
  @Header('Cache-Control', 'no-store')
  @HttpCode(HttpStatus.OK)
  updateAndroidUpdate(@Body() body: UpdateAndroidUpdateDto) {
    return this.androidUpdateService.update(body);
  }
}
