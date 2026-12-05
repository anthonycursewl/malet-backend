import { NoteTrashScheduler } from './note-trash.scheduler';
import { NoteRepository } from '../domain/ports/out/note.repository';

describe('NoteTrashScheduler', () => {
  let scheduler: NoteTrashScheduler;
  let repository: jest.Mocked<NoteRepository>;

  beforeEach(() => {
    repository = {
      purgeDeletedBefore: jest.fn().mockResolvedValue(0),
    } as any;
    scheduler = new NoteTrashScheduler(repository);
  });

  afterEach(() => {
    jest.useRealTimers();
    delete process.env.NOTE_TRASH_RETENTION_DAYS;
    delete process.env.NOTE_TRASH_PURGE_BATCH_SIZE;
  });

  it('usa cutoff de 30 días y para cuando el lote es incompleto', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-05T03:30:00.000Z'));
    repository.purgeDeletedBefore
      .mockResolvedValueOnce(500)
      .mockResolvedValueOnce(120);

    await scheduler.purgeExpiredTrash();

    expect(repository.purgeDeletedBefore).toHaveBeenCalledTimes(2);
    expect(repository.purgeDeletedBefore).toHaveBeenNthCalledWith(
      1,
      new Date('2026-11-05T03:30:00.000Z'),
      500,
    );
    expect(repository.purgeDeletedBefore).toHaveBeenNthCalledWith(
      2,
      new Date('2026-11-05T03:30:00.000Z'),
      500,
    );
  });

  it('respeta la retención y el tamaño de lote configurados', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-05T03:30:00.000Z'));
    process.env.NOTE_TRASH_RETENTION_DAYS = '7';
    process.env.NOTE_TRASH_PURGE_BATCH_SIZE = '2';
    repository.purgeDeletedBefore
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(2)
      .mockResolvedValueOnce(1);

    await scheduler.purgeExpiredTrash();

    expect(repository.purgeDeletedBefore).toHaveBeenCalledTimes(3);
    expect(repository.purgeDeletedBefore).toHaveBeenCalledWith(
      new Date('2026-11-28T03:30:00.000Z'),
      2,
    );
  });

  it('no purga si la retención configurada es inválida', async () => {
    process.env.NOTE_TRASH_RETENTION_DAYS = '0';

    await scheduler.purgeExpiredTrash();

    expect(repository.purgeDeletedBefore).not.toHaveBeenCalled();
  });

  it('absorbe errores para no romper el cron', async () => {
    repository.purgeDeletedBefore.mockRejectedValue(new Error('db down'));

    await expect(scheduler.purgeExpiredTrash()).resolves.toBeUndefined();
  });
});
