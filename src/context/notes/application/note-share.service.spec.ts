import { createHash } from 'crypto';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { NoteShareService } from './note-share.service';
import { Note } from '../domain/entities/note.entity';
import { NoteRepository } from '../domain/ports/out/note.repository';
import {
  NoteShareRecord,
  NoteShareRepository,
} from '../domain/ports/out/note-share.repository';

const TOKEN_HASH = (token: string) =>
  createHash('sha256').update(token).digest('hex');

describe('NoteShareService', () => {
  let service: NoteShareService;
  let shares: jest.Mocked<NoteShareRepository>;
  let notes: jest.Mocked<NoteRepository>;

  const ownerId = 'user-owner';
  const noteId = 'note-1';
  const now = Date.now();

  const makeNote = (user_id = ownerId) =>
    Note.create({
      user_id,
      title: 'Nota privada',
      content: 'Contenido **privado** con [[Otra nota]]',
    });

  const makeShare = (
    overrides: Partial<NoteShareRecord> = {},
  ): NoteShareRecord => ({
    id: 'share-1',
    note_id: noteId,
    created_by: ownerId,
    kind: 'link',
    label: null,
    expires_at: null,
    revoked_at: null,
    created_at: new Date(now),
    last_viewed_at: null,
    view_count: 0,
    shared_with_user_id: null,
    ...overrides,
  });

  beforeEach(() => {
    notes = {
      findById: jest.fn(),
      findPublicLinksBySource: jest.fn().mockResolvedValue([]),
      findPublicBacklinks: jest.fn().mockResolvedValue([]),
    } as any;

    shares = {
      create: jest.fn(),
      listByNote: jest.fn().mockResolvedValue([]),
      countActiveLinkShares: jest.fn().mockResolvedValue(0),
      findActiveUserShare: jest.fn().mockResolvedValue(null),
      findUserShare: jest.fn().mockResolvedValue(null),
      update: jest.fn(),
      revoke: jest.fn(),
      findActiveLinkByTokenHash: jest.fn().mockResolvedValue(null),
      findNoteWithOwner: jest.fn(),
      listSharedWithMe: jest.fn().mockResolvedValue([]),
      searchUsers: jest.fn().mockResolvedValue([]),
      findUserById: jest.fn().mockResolvedValue(null),
      recordView: jest.fn().mockResolvedValue(undefined),
    } as any;

    service = new NoteShareService(shares, notes);
  });

  describe('create link', () => {
    it('returns the raw token once and stores only its SHA-256 hash', async () => {
      notes.findById.mockResolvedValue(makeNote());
      shares.create.mockImplementation(async (data) => makeShare(data));

      const result = await service.create(ownerId, noteId, { kind: 'link' });

      expect(result.kind).toBe('link');
      expect(result.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(result.sharedWith).toBeNull();

      const persisted = shares.create.mock.calls[0][0];
      expect(persisted.token_hash).toBe(TOKEN_HASH(result.token as string));
      expect(persisted.token_hash).not.toBe(result.token);
      expect(JSON.stringify(persisted)).not.toContain(result.token as string);
      expect(persisted.expires_at ?? null).toBeNull();
    });

    it('computes the expiration from expiresInMinutes', async () => {
      notes.findById.mockResolvedValue(makeNote());
      shares.create.mockImplementation(async (data) => makeShare(data));

      const result = await service.create(ownerId, noteId, {
        kind: 'link',
        expiresInMinutes: 60,
      });

      const persisted = shares.create.mock.calls[0][0];
      expect(persisted.expires_at).toBeInstanceOf(Date);
      const delta = (persisted.expires_at as Date).getTime() - Date.now();
      expect(delta).toBeGreaterThan(59 * 60_000);
      expect(delta).toBeLessThanOrEqual(60 * 60_000);
      expect(result.expiresAt).toEqual(persisted.expires_at);
    });

    it('rejects an expiration outside 1..525600 minutes', async () => {
      notes.findById.mockResolvedValue(makeNote());

      await expect(
        service.create(ownerId, noteId, { kind: 'link', expiresInMinutes: 0 }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.create(ownerId, noteId, {
          kind: 'link',
          expiresInMinutes: 525_601,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(shares.create).not.toHaveBeenCalled();
    });

    it('rejects creating more than 20 active link shares', async () => {
      notes.findById.mockResolvedValue(makeNote());
      shares.countActiveLinkShares.mockResolvedValue(20);

      await expect(
        service.create(ownerId, noteId, { kind: 'link' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(shares.create).not.toHaveBeenCalled();
    });

    it('requires note ownership (404 for other users or deleted notes)', async () => {
      notes.findById.mockResolvedValue(null);

      await expect(
        service.create('intruder', noteId, { kind: 'link' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(notes.findById).toHaveBeenCalledWith('intruder', noteId);
    });
  });

  describe('create user share', () => {
    it('rejects an unknown target user', async () => {
      notes.findById.mockResolvedValue(makeNote());
      shares.findUserById.mockResolvedValue(null);

      await expect(
        service.create(ownerId, noteId, { kind: 'user', userId: 'ghost' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(shares.create).not.toHaveBeenCalled();
    });

    it('rejects sharing with yourself', async () => {
      notes.findById.mockResolvedValue(makeNote());

      await expect(
        service.create(ownerId, noteId, { kind: 'user', userId: ownerId }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(shares.findUserById).not.toHaveBeenCalled();
    });

    it('reactivates an existing user share instead of duplicating it', async () => {
      notes.findById.mockResolvedValue(makeNote());
      shares.findUserById.mockResolvedValue({
        id: 'user-2',
        name: 'Ana',
        username: 'ana',
        avatar_url: null,
        verified: true,
      });
      shares.findUserShare.mockResolvedValue(
        makeShare({
          id: 'share-user-2',
          kind: 'user',
          shared_with_user_id: 'user-2',
          expires_at: new Date(now - 60_000),
        }),
      );
      shares.update.mockImplementation(async (_id, data) =>
        makeShare({
          id: 'share-user-2',
          kind: 'user',
          shared_with_user_id: 'user-2',
          expires_at: data.expires_at ?? null,
        }),
      );

      const result = await service.create(ownerId, noteId, {
        kind: 'user',
        userId: 'user-2',
        expiresInMinutes: 30,
      });

      expect(shares.create).not.toHaveBeenCalled();
      expect(shares.update).toHaveBeenCalledWith(
        'share-user-2',
        expect.objectContaining({ expires_at: expect.any(Date) }),
      );
      expect(result.token).toBeNull();
      expect(result.sharedWith).toEqual(
        expect.objectContaining({ id: 'user-2', username: 'ana' }),
      );
    });
  });

  describe('revoke', () => {
    it('revokes an active share owned by the caller', async () => {
      const note = makeNote();
      notes.findById.mockResolvedValue(note);
      shares.revoke.mockResolvedValue(true);

      await expect(
        service.revoke(ownerId, noteId, 'share-1'),
      ).resolves.toBeUndefined();
      expect(shares.revoke).toHaveBeenCalledWith(
        note.getId(),
        'share-1',
        expect.any(Date),
      );
    });

    it('returns 404 when the share does not exist or is already revoked', async () => {
      notes.findById.mockResolvedValue(makeNote());
      shares.revoke.mockResolvedValue(false);

      await expect(
        service.revoke(ownerId, noteId, 'share-x'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('token access', () => {
    it('returns 404 for an expired or revoked token', async () => {
      shares.findActiveLinkByTokenHash.mockResolvedValue(null);

      await expect(service.getByToken('whatever')).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(shares.recordView).not.toHaveBeenCalled();
    });

    it('resolves a valid token, records the view and tags the share', async () => {
      const note = makeNote();
      shares.findActiveLinkByTokenHash.mockResolvedValue({
        share: makeShare({ expires_at: new Date(now + 60_000) }),
        note,
        author: {
          id: ownerId,
          name: 'Dueño',
          username: 'owner',
          avatar_url: null,
          verified: true,
          verification_type: null,
        },
      });

      const article = await service.getByToken('raw-token');

      expect(shares.findActiveLinkByTokenHash).toHaveBeenCalledWith(
        TOKEN_HASH('raw-token'),
      );
      expect(article.share).toEqual({
        kind: 'link',
        expiresAt: expect.any(Date),
      });
      expect(article.author.username).toBe('owner');
      expect(article).not.toHaveProperty('user_id');
      expect(article).not.toHaveProperty('is_public');
      expect(shares.recordView).toHaveBeenCalledWith(
        'share-1',
        expect.any(Date),
      );
    });

    it('does not fail the read when recording the view fails', async () => {
      const note = makeNote();
      shares.findActiveLinkByTokenHash.mockResolvedValue({
        share: makeShare(),
        note,
        author: {
          id: ownerId,
          name: 'Dueño',
          username: 'owner',
          avatar_url: null,
          verified: false,
          verification_type: null,
        },
      });
      shares.recordView.mockRejectedValue(new Error('boom'));

      await expect(service.getByToken('raw-token')).resolves.toEqual(
        expect.objectContaining({ id: note.getId() }),
      );
    });
  });

  describe('getForUser', () => {
    const owner = {
      id: ownerId,
      name: 'Dueño',
      username: 'owner',
      avatar_url: null,
      verified: false,
      verification_type: null,
    };

    it('lets the owner read without a share and with public links only', async () => {
      const note = makeNote();
      shares.findNoteWithOwner.mockResolvedValue({ note, author: owner });
      notes.findPublicLinksBySource.mockResolvedValue([
        {
          raw_title: 'Otra nota',
          alias: null,
          target_note_id: 'note-2',
          target_slug: 'otra-nota',
        },
      ]);
      notes.findPublicBacklinks.mockResolvedValue([]);

      const article = await service.getForUser(ownerId, noteId);

      expect(article.share).toBeNull();
      expect(article.links).toEqual([
        {
          raw_title: 'Otra nota',
          alias: null,
          target_note_id: 'note-2',
          target_slug: 'otra-nota',
          normalized_title: 'otra nota',
        },
      ]);
      expect(article.linkMap).toEqual({ 'otra nota': 'note-2' });
      expect(shares.findActiveUserShare).not.toHaveBeenCalled();
    });

    it('resolves the article ref by slug and keeps the internal UUID', async () => {
      const note = makeNote();
      shares.findNoteWithOwner.mockResolvedValue({ note, author: owner });

      const article = await service.getForUser(ownerId, 'nota-privada');

      expect(shares.findNoteWithOwner).toHaveBeenCalledWith('nota-privada');
      expect(article.id).toBe(note.getId());
      expect(article.slug).toBe(note.getSlug());
    });

    it('lets a user with an active share read the note', async () => {
      const note = makeNote();
      shares.findNoteWithOwner.mockResolvedValue({ note, author: owner });
      shares.findActiveUserShare.mockResolvedValue(
        makeShare({
          kind: 'user',
          shared_with_user_id: 'user-2',
          expires_at: new Date(now + 60_000),
        }),
      );

      const article = await service.getForUser('user-2', noteId);

      expect(article.share).toEqual({
        kind: 'user',
        expiresAt: expect.any(Date),
      });
    });

    it('returns a uniform 404 without an active share', async () => {
      shares.findNoteWithOwner.mockResolvedValue({
        note: makeNote(),
        author: owner,
      });
      shares.findActiveUserShare.mockResolvedValue(null);

      await expect(
        service.getForUser('intruder', noteId),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('returns 404 for a missing or deleted note', async () => {
      shares.findNoteWithOwner.mockResolvedValue(null);

      await expect(service.getForUser(ownerId, noteId)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('list and shared-with-me', () => {
    it('never exposes token or hash in the owner list', async () => {
      notes.findById.mockResolvedValue(makeNote());
      shares.listByNote.mockResolvedValue([
        {
          ...makeShare(),
          token_hash: 'a'.repeat(64),
          shared_with: null,
        } as any,
      ]);

      const [item] = await service.list(ownerId, noteId);

      expect(item).toEqual(
        expect.objectContaining({
          id: 'share-1',
          kind: 'link',
          expiresAt: null,
          revokedAt: null,
        }),
      );
      expect(item).not.toHaveProperty('token');
      expect(item).not.toHaveProperty('token_hash');
      expect(item).not.toHaveProperty('note_id');
    });

    it('maps shared-with-me rows to note summaries plus owner', async () => {
      shares.listSharedWithMe.mockResolvedValue([
        {
          share: makeShare({ kind: 'user', expires_at: new Date(now + 1) }),
          note: makeNote(),
          owner: {
            id: ownerId,
            name: 'Dueño',
            username: 'owner',
            avatar_url: null,
            verified: true,
          },
        },
      ]);

      const [item] = await service.sharedWithMe('user-2');

      expect(item).toEqual(
        expect.objectContaining({
          id: expect.any(String),
          title: 'Nota privada',
          word_count: expect.any(Number),
          owner: expect.objectContaining({ id: ownerId }),
          expires_at: expect.any(Date),
        }),
      );
      expect(item.excerpt).toEqual(expect.any(String));
      expect(item).not.toHaveProperty('content');
    });

    it('returns no targets for an empty search', async () => {
      await expect(service.searchTargets(ownerId, '  ')).resolves.toEqual([]);
      expect(shares.searchUsers).not.toHaveBeenCalled();
    });
  });
});
