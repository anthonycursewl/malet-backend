import { PayloadTooLargeException } from '@nestjs/common';
import { NoteImageSizeFilter } from './note-image-size.filter';

describe('NoteImageSizeFilter', () => {
  it('maps multer 413 to a 400 with a clear message', () => {
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const host = {
      switchToHttp: () => ({ getResponse: () => ({ status }) }),
    } as any;

    new NoteImageSizeFilter().catch(new PayloadTooLargeException(), host);

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith({
      statusCode: 400,
      message: 'The image must be 5 MB or smaller',
      error: 'Bad Request',
    });
  });
});
