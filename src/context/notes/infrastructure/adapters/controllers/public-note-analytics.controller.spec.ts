import { Test, TestingModule } from '@nestjs/testing';
import { PublicNoteAnalyticsController } from './public-note-analytics.controller';
import {
  NOTE_ANALYTICS_USECASE,
  NoteAnalyticsUseCase,
} from '../../../domain/ports/in/note-analytics.usecase';
import { BlocklistService } from '../../../application/blocklist.service';
import { IpReputationService } from '../../../application/ip-reputation.service';
import { TurnstileService } from '../../../application/turnstile.service';

describe('PublicNoteAnalyticsController', () => {
  let controller: PublicNoteAnalyticsController;
  let analytics: jest.Mocked<NoteAnalyticsUseCase>;

  const req = {
    headers: {
      'x-forwarded-for': '203.0.113.9',
      'user-agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'cf-ipcountry': 've',
      'cf-asn': '8048',
    },
    ip: '10.0.0.1',
    socket: {},
  } as any;

  beforeEach(async () => {
    analytics = {
      startView: jest.fn().mockResolvedValue({ viewId: 'view-1' }),
      updateView: jest.fn().mockResolvedValue(undefined),
      addEvents: jest.fn().mockResolvedValue(2),
    } as any;

    const module: TestingModule = await Test.createTestingModule({
      controllers: [PublicNoteAnalyticsController],
      providers: [
        { provide: NOTE_ANALYTICS_USECASE, useValue: analytics },
        {
          provide: BlocklistService,
          useValue: { isBlocked: jest.fn().mockResolvedValue(false) },
        },
        {
          provide: IpReputationService,
          useValue: { getCached: jest.fn().mockResolvedValue(null) },
        },
        {
          provide: TurnstileService,
          useValue: {
            verify: jest.fn().mockResolvedValue({
              configured: false,
              success: true,
              action: null,
              hostname: null,
            }),
          },
        },
      ],
    }).compile();

    controller = module.get(PublicNoteAnalyticsController);
  });

  it('starts a view with the client ids and the server context', async () => {
    const result = await controller.startView(
      'note-1',
      {
        visitorId: 'visitor-1',
        sessionId: 'session-1',
        referrer: 'https://example.com',
        language: 'es',
        screen: '1280x720',
      },
      req,
    );

    expect(result).toEqual({ viewId: 'view-1' });
    expect(analytics.startView).toHaveBeenCalledWith(
      'note-1',
      {
        visitor_id: 'visitor-1',
        session_id: 'session-1',
        referrer: 'https://example.com',
        language: 'es',
        screen: '1280x720',
      },
      expect.objectContaining({
        ip: '10.0.0.1',
        country: 'VE',
        asn: '8048',
        user_agent: expect.stringContaining('Chrome'),
      }),
    );
  });

  it('updates duration and scroll', async () => {
    const result = await controller.updateView('note-1', 'view-1', {
      durationMs: 1500,
      scrollDepth: 60,
    });

    expect(result).toEqual({ success: true });
    expect(analytics.updateView).toHaveBeenCalledWith('note-1', 'view-1', {
      duration_ms: 1500,
      scroll_depth: 60,
    });
  });

  it('forwards the event batch and returns the inserted count', async () => {
    const at = new Date('2026-11-30T10:00:00.000Z');

    const result = await controller.addEvents('note-1', 'view-1', {
      events: [{ type: 'share', target: 'twitter', label: 'Compartir', at }],
    });

    expect(result).toEqual({ inserted: 2 });
    expect(analytics.addEvents).toHaveBeenCalledWith('note-1', 'view-1', [
      {
        type: 'share',
        target: 'twitter',
        label: 'Compartir',
        occurred_at: at,
      },
    ]);
  });
});
