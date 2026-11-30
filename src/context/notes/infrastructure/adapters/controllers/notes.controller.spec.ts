import { BadRequestException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { NotesController } from './notes.controller';
import {
  NOTES_USECASE,
  NotesUseCase,
} from '../../../domain/ports/in/notes.usecase';

describe('NotesController', () => {
  let controller: NotesController;
  let useCase: jest.Mocked<NotesUseCase>;

  const makeFile = (): Express.Multer.File =>
    ({
      fieldname: 'file',
      originalname: 'foto.png',
      mimetype: 'image/png',
      size: 1024,
      buffer: Buffer.from('raw-image'),
    }) as Express.Multer.File;

  beforeEach(async () => {
    useCase = {
      uploadImage: jest.fn(),
    } as any;

    const module: TestingModule = await Test.createTestingModule({
      controllers: [NotesController],
      providers: [{ provide: NOTES_USECASE, useValue: useCase }],
    }).compile();

    controller = module.get(NotesController);
  });

  it('delegates the note image upload and returns the storage url', async () => {
    useCase.uploadImage.mockResolvedValue({
      url: 'https://cdn.test/notes/user-1/photo.jpg',
      mime_type: 'image/jpeg',
    });

    const file = makeFile();
    const result = await controller.uploadImage({ userId: 'user-1' }, file);

    expect(useCase.uploadImage).toHaveBeenCalledWith('user-1', file);
    expect(result).toEqual({
      url: 'https://cdn.test/notes/user-1/photo.jpg',
      mime_type: 'image/jpeg',
    });
  });

  it('rejects the request when the multipart file is missing', async () => {
    await expect(
      controller.uploadImage({ userId: 'user-1' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(useCase.uploadImage).not.toHaveBeenCalled();
  });
});
