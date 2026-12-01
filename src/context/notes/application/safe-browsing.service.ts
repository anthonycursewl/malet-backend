import { BadRequestException, Injectable, Logger } from '@nestjs/common';

const TIMEOUT_MS = 2500;
const MAX_URLS = 10;

function extractUrls(content: string): string[] {
  const urls = new Set<string>();
  const pattern = /https?:\/\/[^\s<>"')\]]+/gi;

  for (const match of content.matchAll(pattern)) {
    const url = match[0].replace(/[.,;:]+$/, '');
    if (!url) continue;
    urls.add(url);
    if (urls.size >= MAX_URLS) break;
  }

  return [...urls];
}

interface ThreatMatch {
  threatType?: string;
  platformType?: string;
  threat?: { url?: string };
}

/**
 * Google Safe Browsing al publicar una nota. Sin API key queda desactivado;
 * si el proveedor falla, no se bloquea la publicación (fail-open).
 */
@Injectable()
export class SafeBrowsingService {
  private readonly logger = new Logger('SafeBrowsingService');

  async assertSafe(content: string): Promise<void> {
    const key = process.env.GOOGLE_SAFE_BROWSING_API_KEY;
    if (!key) return;

    const urls = extractUrls(content);
    if (urls.length === 0) return;

    try {
      const response = await fetch(
        `https://safebrowsing.googleapis.com/v4/threatMatches:find?key=${encodeURIComponent(key)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(TIMEOUT_MS),
          body: JSON.stringify({
            client: {
              clientId: 'malet-notes',
              clientVersion: '1.0.0',
            },
            threatInfo: {
              threatTypes: [
                'MALWARE',
                'SOCIAL_ENGINEERING',
                'UNWANTED_SOFTWARE',
                'POTENTIALLY_HARMFUL_APPLICATION',
              ],
              platformTypes: ['ANY_PLATFORM'],
              threatEntryTypes: ['URL'],
              threatEntries: urls.map((url) => ({ url })),
            },
          }),
        },
      );

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const data = (await response.json()) as { matches?: ThreatMatch[] };
      if ((data.matches?.length ?? 0) > 0) {
        throw new BadRequestException(
          'La nota contiene enlaces marcados como peligrosos y no se puede publicar.',
        );
      }
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      this.logger.warn(
        `Safe Browsing check failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
