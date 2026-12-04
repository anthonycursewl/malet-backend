import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import {
  AndroidUpdateMode,
  UpdateAndroidUpdateDto,
} from './dtos/update-android-update.dto';

export interface AndroidUpdateManifest {
  enabled: boolean;
  mode: AndroidUpdateMode;
  latestVersion: string;
  latestVersionCode: number;
  minSupportedVersion: string | null;
  apkUrl: string | null;
  sha256: string | null;
  sizeBytes: number | null;
  notes: string;
  publishedAt: string;
  playStoreUrl: string;
}

export const MAX_ANDROID_APK_BYTES = 300 * 1024 * 1024;
export const DEFAULT_ANDROID_PLAY_STORE_URL =
  'https://play.google.com/store/apps/details?id=com.cursewlx.maletapp';

const UPDATE_MODES: readonly AndroidUpdateMode[] = [
  'sideload',
  'playstore',
  'off',
];
const EPOCH_ISO = new Date(0).toISOString();

/**
 * Manifest público de la app Android.
 *
 * La fuente principal es `storage/updates/android.json` (mutable, configurable
 * con `ANDROID_UPDATES_FILE`). Si el archivo no existe o está corrupto se cae a
 * las variables `ANDROID_UPDATE_*`; si tampoco hay nada, la actualización queda
 * deshabilitada sin romper el endpoint.
 */
@Injectable()
export class AndroidUpdateService {
  private readonly logger = new Logger(AndroidUpdateService.name);

  getUpdatesFilePath(): string {
    return path.resolve(
      process.env.ANDROID_UPDATES_FILE || 'storage/updates/android.json',
    );
  }

  getManifest(): AndroidUpdateManifest {
    const fromEnv = this.buildFromEnv();
    const fromFile = this.readManifestFile();

    return this.normalize(fromFile ? { ...fromEnv, ...fromFile } : fromEnv);
  }

  update(patch: UpdateAndroidUpdateDto): AndroidUpdateManifest {
    const cleanPatch = this.withoutUndefined(patch);
    const current = this.getManifest();
    const next = this.normalize({
      ...current,
      ...cleanPatch,
      publishedAt: cleanPatch.publishedAt || new Date().toISOString(),
    });

    this.validateManifest(next);
    this.writeManifestFile(next);
    this.logger.log(
      `Android update manifest updated: ${next.mode} v${next.latestVersion} (${next.latestVersionCode}) enabled=${next.enabled}`,
    );

    return next;
  }

  private buildFromEnv(): AndroidUpdateManifest {
    const envModeRaw = this.envString('ANDROID_UPDATE_MODE');
    const mode = this.parseMode(envModeRaw);
    const enabledRaw = this.envString('ANDROID_UPDATE_ENABLED');
    const enabled =
      enabledRaw === undefined
        ? mode !== 'off'
        : this.parseBoolean(enabledRaw, mode !== 'off');

    return this.normalize({
      enabled,
      mode,
      latestVersion: this.envString('ANDROID_UPDATE_VERSION') || '0.0.0',
      latestVersionCode: this.parseInteger(
        this.envString('ANDROID_UPDATE_VERSION_CODE'),
        0,
      ),
      minSupportedVersion: this.envString('ANDROID_UPDATE_MIN_VERSION') || null,
      apkUrl: this.envString('ANDROID_UPDATE_APK_URL') || null,
      sha256: this.envString('ANDROID_UPDATE_SHA256') || null,
      sizeBytes: this.parseNullableInteger(
        this.envString('ANDROID_UPDATE_SIZE_BYTES'),
      ),
      notes: this.envString('ANDROID_UPDATE_NOTES') || '',
      publishedAt: EPOCH_ISO,
      playStoreUrl:
        this.envString('ANDROID_PLAY_STORE_URL') ||
        DEFAULT_ANDROID_PLAY_STORE_URL,
    });
  }

  private readManifestFile(): Partial<AndroidUpdateManifest> | null {
    const filePath = this.getUpdatesFilePath();
    try {
      const raw = fs.readFileSync(filePath, 'utf-8');
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        this.logger.warn(`Android update file is not an object: ${filePath}`);
        return null;
      }
      return parsed as Partial<AndroidUpdateManifest>;
    } catch (error: any) {
      if (error?.code !== 'ENOENT') {
        this.logger.warn(
          `Failed to read Android update file ${filePath}: ${error?.message}`,
        );
      }
      return null;
    }
  }

  private writeManifestFile(manifest: AndroidUpdateManifest): void {
    const filePath = this.getUpdatesFilePath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmpPath = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(manifest, null, 2), 'utf-8');
    fs.renameSync(tmpPath, filePath);
  }

  private normalize(
    input: Partial<AndroidUpdateManifest>,
  ): AndroidUpdateManifest {
    const mode = this.parseMode(input.mode);
    const latestVersion =
      typeof input.latestVersion === 'string' && input.latestVersion.trim()
        ? input.latestVersion.trim()
        : '0.0.0';
    const minSupportedVersion =
      typeof input.minSupportedVersion === 'string' &&
      input.minSupportedVersion.trim()
        ? input.minSupportedVersion.trim()
        : null;
    const apkUrl =
      typeof input.apkUrl === 'string' && input.apkUrl.trim()
        ? input.apkUrl.trim()
        : null;
    const sha256 =
      typeof input.sha256 === 'string' && input.sha256.trim()
        ? input.sha256.trim().toLowerCase()
        : null;
    const playStoreUrl =
      typeof input.playStoreUrl === 'string' && input.playStoreUrl.trim()
        ? input.playStoreUrl.trim()
        : DEFAULT_ANDROID_PLAY_STORE_URL;

    return {
      enabled: mode === 'off' ? false : input.enabled === true,
      mode,
      latestVersion,
      latestVersionCode: this.parseInteger(input.latestVersionCode, 0),
      minSupportedVersion,
      apkUrl,
      sha256,
      sizeBytes: this.parseNullableInteger(input.sizeBytes),
      notes: typeof input.notes === 'string' ? input.notes : '',
      publishedAt: this.normalizeDate(input.publishedAt),
      playStoreUrl,
    };
  }

  private validateManifest(manifest: AndroidUpdateManifest): void {
    if (manifest.enabled) {
      if (manifest.mode === 'off') {
        throw new BadRequestException(
          'enabled cannot be true when mode is off',
        );
      }
      if (
        !/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(manifest.latestVersion)
      ) {
        throw new BadRequestException(
          'latestVersion must look like 1.2.3 when enabled',
        );
      }
      if (manifest.latestVersionCode <= 0) {
        throw new BadRequestException(
          'latestVersionCode must be greater than 0 when enabled',
        );
      }
      if (manifest.mode === 'sideload' && !manifest.apkUrl) {
        throw new BadRequestException(
          'apkUrl is required when mode is sideload and the update is enabled',
        );
      }
    }

    if (manifest.apkUrl) {
      this.assertSecureUrl(manifest.apkUrl, 'apkUrl');
    }
    if (manifest.playStoreUrl) {
      this.assertSecureUrl(manifest.playStoreUrl, 'playStoreUrl');
    }

    if (manifest.sizeBytes !== null) {
      if (
        manifest.sizeBytes <= 0 ||
        manifest.sizeBytes > MAX_ANDROID_APK_BYTES
      ) {
        throw new BadRequestException(
          `sizeBytes must be between 1 and ${MAX_ANDROID_APK_BYTES}`,
        );
      }
    }

    if (manifest.sha256 && !/^[a-f0-9]{64}$/.test(manifest.sha256)) {
      throw new BadRequestException('sha256 must be a 64 character hex string');
    }

    if (
      manifest.minSupportedVersion &&
      this.compareVersions(
        manifest.minSupportedVersion,
        manifest.latestVersion,
      ) > 0
    ) {
      throw new BadRequestException(
        'minSupportedVersion cannot be greater than latestVersion',
      );
    }

    if (Number.isNaN(new Date(manifest.publishedAt).getTime())) {
      throw new BadRequestException('publishedAt must be a valid ISO date');
    }
  }

  private assertSecureUrl(value: string, field: string): void {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      throw new BadRequestException(`${field} must be a valid URL`);
    }

    const isLocal =
      url.hostname === 'localhost' ||
      url.hostname === '127.0.0.1' ||
      url.hostname === '::1';
    if (url.protocol !== 'https:' && !(isLocal && url.protocol === 'http:')) {
      throw new BadRequestException(`${field} must use https`);
    }
  }

  private parseMode(value: unknown): AndroidUpdateMode {
    return typeof value === 'string' &&
      UPDATE_MODES.includes(value as AndroidUpdateMode)
      ? (value as AndroidUpdateMode)
      : 'off';
  }

  private parseBoolean(value: string, fallback: boolean): boolean {
    const normalized = value.trim().toLowerCase();
    if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
    if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
    return fallback;
  }

  private parseInteger(value: unknown, fallback: number): number {
    const parsed =
      typeof value === 'number'
        ? value
        : typeof value === 'string' && value.trim() !== ''
          ? Number(value)
          : NaN;
    if (!Number.isFinite(parsed)) return fallback;
    return Math.max(0, Math.trunc(parsed));
  }

  private parseNullableInteger(value: unknown): number | null {
    if (value === null || value === undefined || value === '') return null;
    const parsed = this.parseInteger(value, 0);
    return parsed > 0 ? parsed : null;
  }

  private normalizeDate(value: unknown): string {
    if (typeof value === 'string') {
      const date = new Date(value);
      if (!Number.isNaN(date.getTime())) return date.toISOString();
    }
    return EPOCH_ISO;
  }

  private envString(name: string): string | undefined {
    const value = process.env[name]?.trim();
    return value ? value : undefined;
  }

  private withoutUndefined<T extends object>(value: T): T {
    return Object.fromEntries(
      Object.entries(value).filter(([, entry]) => entry !== undefined),
    ) as T;
  }

  /**
   * Comparación semver mínima (misma lógica que usa la app) para validar que
   * `minSupportedVersion` no supere a `latestVersion`.
   */
  private compareVersions(left: string, right: string): number {
    const parse = (version: string): number[] =>
      version
        .trim()
        .replace(/^v/i, '')
        .split('+')[0]
        .split('-')[0]
        .split('.')
        .map((part) => {
          const match = /^\d+/.exec(part);
          return match ? Number(match[0]) : 0;
        });

    const a = parse(left);
    const b = parse(right);
    const length = Math.max(a.length, b.length, 3);
    for (let index = 0; index < length; index += 1) {
      const difference = (a[index] ?? 0) - (b[index] ?? 0);
      if (difference !== 0) return difference > 0 ? 1 : -1;
    }
    return 0;
  }
}
