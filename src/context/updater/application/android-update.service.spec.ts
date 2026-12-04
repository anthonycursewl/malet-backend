import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { BadRequestException } from '@nestjs/common';
import {
  AndroidUpdateService,
  DEFAULT_ANDROID_PLAY_STORE_URL,
} from './android-update.service';

const ANDROID_ENV_KEYS = [
  'ANDROID_UPDATES_FILE',
  'ANDROID_UPDATE_ENABLED',
  'ANDROID_UPDATE_MODE',
  'ANDROID_UPDATE_VERSION',
  'ANDROID_UPDATE_VERSION_CODE',
  'ANDROID_UPDATE_MIN_VERSION',
  'ANDROID_UPDATE_APK_URL',
  'ANDROID_UPDATE_SHA256',
  'ANDROID_UPDATE_SIZE_BYTES',
  'ANDROID_UPDATE_NOTES',
  'ANDROID_PLAY_STORE_URL',
];

describe('AndroidUpdateService', () => {
  let service: AndroidUpdateService;
  let tempDir: string;
  let originalEnv: Record<string, string | undefined>;

  beforeEach(() => {
    originalEnv = {};
    for (const key of ANDROID_ENV_KEYS) {
      originalEnv[key] = process.env[key];
      delete process.env[key];
    }

    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'malet-android-update-'));
    process.env.ANDROID_UPDATES_FILE = path.join(tempDir, 'android.json');
    service = new AndroidUpdateService();
  });

  afterEach(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
    for (const key of ANDROID_ENV_KEYS) {
      if (originalEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = originalEnv[key];
      }
    }
  });

  it('returns a disabled manifest when there is no file or env', () => {
    expect(service.getManifest()).toEqual({
      enabled: false,
      mode: 'off',
      latestVersion: '0.0.0',
      latestVersionCode: 0,
      minSupportedVersion: null,
      apkUrl: null,
      sha256: null,
      sizeBytes: null,
      notes: '',
      publishedAt: new Date(0).toISOString(),
      playStoreUrl: DEFAULT_ANDROID_PLAY_STORE_URL,
    });
  });

  it('falls back to ANDROID_UPDATE_* env values', () => {
    process.env.ANDROID_UPDATE_MODE = 'sideload';
    process.env.ANDROID_UPDATE_VERSION = '1.2.10';
    process.env.ANDROID_UPDATE_VERSION_CODE = '42';
    process.env.ANDROID_UPDATE_MIN_VERSION = '1.0.0';
    process.env.ANDROID_UPDATE_APK_URL =
      'https://cdn.malet.app/releases/malet-1.2.10.apk';
    process.env.ANDROID_UPDATE_SHA256 = 'a'.repeat(64);
    process.env.ANDROID_UPDATE_SIZE_BYTES = '123456';
    process.env.ANDROID_UPDATE_NOTES = 'Mejoras';
    process.env.ANDROID_PLAY_STORE_URL =
      'https://play.google.com/store/apps/details?id=com.cursewlx.maletapp';

    const manifest = service.getManifest();

    expect(manifest.enabled).toBe(true);
    expect(manifest.mode).toBe('sideload');
    expect(manifest.latestVersion).toBe('1.2.10');
    expect(manifest.latestVersionCode).toBe(42);
    expect(manifest.minSupportedVersion).toBe('1.0.0');
    expect(manifest.sha256).toBe('a'.repeat(64));
    expect(manifest.sizeBytes).toBe(123456);
    expect(manifest.notes).toBe('Mejoras');
  });

  it('lets the mutable JSON file override env values', () => {
    process.env.ANDROID_UPDATE_MODE = 'playstore';
    process.env.ANDROID_UPDATE_VERSION = '1.0.0';
    process.env.ANDROID_UPDATE_VERSION_CODE = '1';

    fs.writeFileSync(
      process.env.ANDROID_UPDATES_FILE as string,
      JSON.stringify({
        enabled: true,
        mode: 'sideload',
        latestVersion: '2.0.0',
        latestVersionCode: 200,
        apkUrl: 'https://cdn.malet.app/releases/malet-2.0.0.apk',
        sha256: 'b'.repeat(64),
        sizeBytes: 1000,
        notes: 'Desde archivo',
      }),
      'utf-8',
    );

    const manifest = service.getManifest();

    expect(manifest.mode).toBe('sideload');
    expect(manifest.latestVersion).toBe('2.0.0');
    expect(manifest.latestVersionCode).toBe(200);
    expect(manifest.notes).toBe('Desde archivo');
  });

  it('writes the manifest atomically and merges partial updates', () => {
    const created = service.update({
      enabled: true,
      mode: 'playstore',
      latestVersion: '1.4.0',
      latestVersionCode: 14,
      notes: 'Publicada en Play',
    });

    expect(created.enabled).toBe(true);
    expect(created.mode).toBe('playstore');
    expect(created.apkUrl).toBeNull();

    const stored = JSON.parse(
      fs.readFileSync(process.env.ANDROID_UPDATES_FILE as string, 'utf-8'),
    );
    expect(stored.latestVersion).toBe('1.4.0');

    const patched = service.update({ enabled: false });
    expect(patched.enabled).toBe(false);
    expect(patched.latestVersion).toBe('1.4.0');
  });

  it('rejects insecure APK urls', () => {
    expect(() =>
      service.update({
        enabled: true,
        mode: 'sideload',
        latestVersion: '1.1.0',
        latestVersionCode: 11,
        apkUrl: 'http://cdn.malet.app/malet.apk',
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects a sideload manifest without an APK url', () => {
    expect(() =>
      service.update({
        enabled: true,
        mode: 'sideload',
        latestVersion: '1.1.0',
        latestVersionCode: 11,
      }),
    ).toThrow(BadRequestException);
  });

  it('rejects a minSupportedVersion newer than latestVersion', () => {
    expect(() =>
      service.update({
        enabled: true,
        mode: 'playstore',
        latestVersion: '1.1.0',
        latestVersionCode: 11,
        minSupportedVersion: '2.0.0',
      }),
    ).toThrow(BadRequestException);
  });

  it('ignores a corrupt JSON file instead of breaking', () => {
    process.env.ANDROID_UPDATE_MODE = 'playstore';
    process.env.ANDROID_UPDATE_VERSION = '1.5.0';
    process.env.ANDROID_UPDATE_VERSION_CODE = '15';
    fs.writeFileSync(
      process.env.ANDROID_UPDATES_FILE as string,
      '{ definitely not json',
      'utf-8',
    );

    const manifest = service.getManifest();
    expect(manifest.enabled).toBe(true);
    expect(manifest.mode).toBe('playstore');
    expect(manifest.latestVersion).toBe('1.5.0');
  });
});
