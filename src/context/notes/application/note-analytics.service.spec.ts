import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { NoteAnalyticsService } from './note-analytics.service';
import {
  NOTE_ANALYTICS_REPOSITORY_PORT,
  NoteAnalyticsData,
  NoteAnalyticsRepository,
} from '../domain/ports/out/note-analytics.repository';
import { VisitorContext } from '../domain/ports/in/note-analytics.usecase';
import { NoteRiskService } from './note-risk.service';

describe('NoteAnalyticsService', () => {
  let service: NoteAnalyticsService;
  let repository: jest.Mocked<NoteAnalyticsRepository>;
  let noteRisk: { enqueueView: jest.Mock };

  const context: VisitorContext = {
    ip: '203.0.113.5',
    user_agent:
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    country: 'VE',
    region: 'Lara',
    city: 'Barquisimeto',
    isp: null,
    asn: '8048',
  };

  const analyticsData: NoteAnalyticsData = {
    totals: {
      views: 10,
      unique_visitors: 7,
      sessions: 8,
      avg_duration_ms: 1234.6,
      median_duration_ms: 1000.4,
    },
    events: 4,
    quality: {
      valid_views: 8,
      discarded_views: 2,
      suspicious_views: 3,
      bot_views: 1,
      top_reasons: [{ key: 'no_js', count: 2 }],
    },
    by_day: [{ date: '2026-11-01', views: 5, visitors: 4 }],
    devices: [{ key: 'mobile', count: 6 }],
    browsers: [{ key: 'Chrome', count: 6 }],
    os: [{ key: 'Android', count: 6 }],
    countries: [{ key: 'VE', count: 6 }],
    isps: [{ key: 'unknown', count: 6 }],
    asns: [{ key: '8048', count: 6 }],
    referrers: [{ key: 'direct', count: 6 }],
    top_events: [{ type: 'click', target: '#cta', count: 2 }],
    recent: [
      {
        viewed_at: new Date('2026-11-01T12:00:00.000Z'),
        country: 'VE',
        region: null,
        city: null,
        device_type: 'mobile',
        browser: 'Chrome',
        os: 'Android',
        isp: null,
        asn: null,
        ip: '203.0.113.5',
        duration_ms: 1200,
        scroll_depth: 50,
        referrer: null,
      },
    ],
  };

  beforeEach(async () => {
    repository = {
      isPublicNote: jest.fn().mockResolvedValue(true),
      isOwnedNote: jest.fn().mockResolvedValue(true),
      createView: jest.fn().mockResolvedValue({ id: 'view-1' }),
      findView: jest.fn(),
      updateView: jest.fn().mockResolvedValue(undefined),
      countEvents: jest.fn().mockResolvedValue(0),
      createEvents: jest.fn().mockResolvedValue(2),
      getAnalytics: jest.fn().mockResolvedValue(analyticsData),
      deleteViewsOlderThan: jest.fn().mockResolvedValue(3),
      anonymizeIpsOlderThan: jest.fn().mockResolvedValue(4),
    } as any;

    noteRisk = { enqueueView: jest.fn().mockResolvedValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NoteAnalyticsService,
        { provide: NOTE_ANALYTICS_REPOSITORY_PORT, useValue: repository },
        { provide: NoteRiskService, useValue: noteRisk },
      ],
    }).compile();

    service = module.get(NoteAnalyticsService);
  });

  describe('startView', () => {
    it('stores the view with server-side device data and the client ids', async () => {
      const result = await service.startView(
        'note-1',
        {
          visitor_id: 'visitor-1',
          session_id: 'session-1',
          referrer: 'https://example.com/post',
          language: 'es-VE',
          screen: '390x844',
        },
        context,
      );

      expect(result).toEqual({ viewId: 'view-1' });
      expect(repository.isPublicNote).toHaveBeenCalledWith('note-1');
      expect(repository.createView).toHaveBeenCalledWith(
        expect.objectContaining({
          note_id: 'note-1',
          visitor_id: 'visitor-1',
          session_id: 'session-1',
          ip: '203.0.113.5',
          country: 'VE',
          region: 'Lara',
          city: 'Barquisimeto',
          asn: '8048',
          referrer: 'https://example.com/post',
          language: 'es-VE',
          screen: '390x844',
          device_type: 'mobile',
          browser: 'Mobile Safari',
          os: 'iOS',
          ip_hash: expect.stringMatching(/^[a-f0-9]{32}$/),
          dedup_bucket: expect.any(Date),
        }),
      );
      expect(noteRisk.enqueueView).toHaveBeenCalledWith(
        'view-1',
        expect.stringMatching(/^[a-f0-9]{32}$/),
      );
    });

    it('404s for private or missing notes', async () => {
      repository.isPublicNote.mockResolvedValue(false);

      await expect(
        service.startView('private', {}, context),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repository.createView).not.toHaveBeenCalled();
    });
  });

  describe('updateView', () => {
    it('keeps the maximum duration and updates scroll/last_seen_at', async () => {
      repository.findView.mockResolvedValue({
        id: 'view-1',
        duration_ms: 1000,
        scroll_depth: 10,
        viewed_at: new Date(Date.now() - 10_000),
      });

      await service.updateView('note-1', 'view-1', {
        duration_ms: 2500,
        scroll_depth: 55,
      });

      const patch = repository.updateView.mock.calls[0][1];
      expect(patch.duration_ms).toBe(2500);
      expect(patch.scroll_depth).toBe(55);
      expect(patch.last_seen_at).toBeInstanceOf(Date);
    });

    it('never lowers the stored duration', async () => {
      repository.findView.mockResolvedValue({
        id: 'view-1',
        duration_ms: 9000,
        scroll_depth: 80,
        viewed_at: new Date(Date.now() - 20_000),
      });

      await service.updateView('note-1', 'view-1', { duration_ms: 1000 });

      expect(repository.updateView.mock.calls[0][1].duration_ms).toBe(9000);
      expect(repository.updateView.mock.calls[0][1].scroll_depth).toBe(80);
    });

    it('clamps scroll to 0-100 and ignores negative durations', async () => {
      repository.findView.mockResolvedValue({
        id: 'view-1',
        duration_ms: 500,
        scroll_depth: 10,
        viewed_at: new Date(Date.now() - 10_000),
      });

      await service.updateView('note-1', 'view-1', {
        duration_ms: -100,
        scroll_depth: 150,
      });

      expect(repository.updateView.mock.calls[0][1].duration_ms).toBe(500);
      expect(repository.updateView.mock.calls[0][1].scroll_depth).toBe(100);
    });

    it('caps an implausible duration to the elapsed time', async () => {
      repository.findView.mockResolvedValue({
        id: 'view-1',
        duration_ms: 0,
        scroll_depth: 0,
        viewed_at: new Date(Date.now() - 10_000),
      });

      await service.updateView('note-1', 'view-1', {
        duration_ms: 86_400_000,
      });

      const duration = repository.updateView.mock.calls[0][1].duration_ms;
      expect(duration).toBeGreaterThanOrEqual(10_000);
      expect(duration).toBeLessThanOrEqual(15_100);
    });

    it('404s when the view does not belong to the note', async () => {
      repository.findView.mockResolvedValue(null);

      await expect(
        service.updateView('note-1', 'other-view', { duration_ms: 1 }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repository.updateView).not.toHaveBeenCalled();
    });

    it('404s when the note is not public', async () => {
      repository.isPublicNote.mockResolvedValue(false);

      await expect(
        service.updateView('private', 'view-1', { duration_ms: 1 }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repository.findView).not.toHaveBeenCalled();
    });
  });

  describe('addEvents', () => {
    beforeEach(() => {
      repository.findView.mockResolvedValue({
        id: 'view-1',
        duration_ms: 0,
        scroll_depth: 0,
        viewed_at: new Date(Date.now() - 10_000),
      });
    });

    it('inserts the batch and touches the view', async () => {
      const at = new Date();

      const inserted = await service.addEvents('note-1', 'view-1', [
        { type: 'click', target: '#cta', label: 'Comprar', occurred_at: at },
        { type: 'copy' },
      ]);

      expect(inserted).toBe(2);
      expect(repository.createEvents).toHaveBeenCalledWith(
        [
          {
            view_id: 'view-1',
            note_id: 'note-1',
            type: 'click',
            target: '#cta',
            label: 'Comprar',
            occurred_at: at,
          },
          expect.objectContaining({
            view_id: 'view-1',
            note_id: 'note-1',
            type: 'copy',
            target: null,
            label: null,
            occurred_at: expect.any(Date),
          }),
        ],
        'view-1',
        expect.any(Date),
      );
    });

    it('rejects unsupported event types', async () => {
      await expect(
        service.addEvents('note-1', 'view-1', [{ type: 'dblclick' }]),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.createEvents).not.toHaveBeenCalled();
    });

    it('rejects more than 50 events per request', async () => {
      const events = Array.from({ length: 51 }, () => ({ type: 'click' }));

      await expect(
        service.addEvents('note-1', 'view-1', events),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.createEvents).not.toHaveBeenCalled();
    });

    it('replaces an occurred_at outside the accepted window', async () => {
      const before = Date.now();

      await service.addEvents('note-1', 'view-1', [
        {
          type: 'click',
          occurred_at: new Date('2020-01-01T00:00:00.000Z'),
        },
      ]);

      const [events] = repository.createEvents.mock.calls[0];
      const occurredAt = events[0].occurred_at.getTime();
      expect(occurredAt).toBeGreaterThanOrEqual(before - 5_000);
      expect(occurredAt).toBeLessThanOrEqual(Date.now() + 5_000);
    });

    it('rejects events when the view reached the quota', async () => {
      repository.countEvents.mockResolvedValue(500);

      await expect(
        service.addEvents('note-1', 'view-1', [{ type: 'click' }]),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(repository.createEvents).not.toHaveBeenCalled();
    });

    it('404s for a view from another note', async () => {
      repository.findView.mockResolvedValue(null);

      await expect(
        service.addEvents('note-1', 'view-x', [{ type: 'click' }]),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('getAnalytics', () => {
    it('maps the repository aggregates to the camelCase contract', async () => {
      const result = await service.getAnalytics('user-1', 'note-1');

      expect(result).toEqual({
        totals: {
          views: 10,
          uniqueVisitors: 7,
          sessions: 8,
          avgDurationMs: 1235,
          medianDurationMs: 1000,
          events: 4,
        },
        byDay: [{ date: '2026-11-01', views: 5, visitors: 4 }],
        quality: {
          validViews: 8,
          discardedViews: 2,
          suspiciousViews: 3,
          botViews: 1,
          topReasons: [{ key: 'no_js', count: 2 }],
        },
        devices: [{ key: 'mobile', count: 6 }],
        browsers: [{ key: 'Chrome', count: 6 }],
        os: [{ key: 'Android', count: 6 }],
        countries: [{ key: 'VE', count: 6 }],
        isps: [{ key: 'unknown', count: 6 }],
        asns: [{ key: '8048', count: 6 }],
        referrers: [{ key: 'direct', count: 6 }],
        topEvents: [{ type: 'click', target: '#cta', count: 2 }],
        recent: [
          {
            viewedAt: new Date('2026-11-01T12:00:00.000Z'),
            country: 'VE',
            region: null,
            city: null,
            deviceType: 'mobile',
            browser: 'Chrome',
            os: 'Android',
            isp: null,
            asn: null,
            ip: '203.0.113.0',
            durationMs: 1200,
            scrollDepth: 50,
            referrer: null,
          },
        ],
      });
    });

    it('uses the last 30 days by default', async () => {
      const before = Date.now();

      await service.getAnalytics('user-1', 'note-1');

      const [, from, to] = repository.getAnalytics.mock.calls[0];
      const days = (to.getTime() - from.getTime()) / (24 * 60 * 60 * 1000);
      expect(days).toBeCloseTo(30, 5);
      expect(to.getTime()).toBeGreaterThanOrEqual(before);
    });

    it('treats date-only values as full UTC days', async () => {
      await service.getAnalytics(
        'user-1',
        'note-1',
        '2026-11-01',
        '2026-11-30',
      );

      const [, from, to] = repository.getAnalytics.mock.calls[0];
      expect(from.toISOString()).toBe('2026-11-01T00:00:00.000Z');
      expect(to.toISOString()).toBe('2026-11-30T23:59:59.999Z');
    });

    it('rejects ranges longer than 365 days and inverted ranges', async () => {
      await expect(
        service.getAnalytics(
          'user-1',
          'note-1',
          '2025-01-01T00:00:00.000Z',
          '2026-11-30T00:00:00.000Z',
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        service.getAnalytics(
          'user-1',
          'note-1',
          '2026-11-30T00:00:00.000Z',
          '2026-11-01T00:00:00.000Z',
        ),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(repository.getAnalytics).not.toHaveBeenCalled();
    });

    it('404s when the note is not owned by the user', async () => {
      repository.isOwnedNote.mockResolvedValue(false);

      await expect(
        service.getAnalytics('other-user', 'note-1'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(repository.getAnalytics).not.toHaveBeenCalled();
    });
  });

  describe('cleanupOlderThan', () => {
    it('deletes views older than the retention window', async () => {
      const deleted = await service.cleanupOlderThan(30);

      expect(deleted).toBe(3);
      const cutoff = repository.deleteViewsOlderThan.mock.calls[0][0];
      const days = (Date.now() - cutoff.getTime()) / (24 * 60 * 60 * 1000);
      expect(days).toBeCloseTo(30, 2);
    });

    it('rejects invalid retention windows', async () => {
      await expect(service.cleanupOlderThan(0)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });

  describe('anonymizeIpsOlderThan', () => {
    it('anonymizes IPs older than the privacy window', async () => {
      const anonymized = await service.anonymizeIpsOlderThan(30);

      expect(anonymized).toBe(4);
      const cutoff = repository.anonymizeIpsOlderThan.mock.calls[0][0];
      const days = (Date.now() - cutoff.getTime()) / (24 * 60 * 60 * 1000);
      expect(days).toBeCloseTo(30, 2);
    });

    it('rejects invalid privacy windows', async () => {
      await expect(service.anonymizeIpsOlderThan(0)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });
  });
});
