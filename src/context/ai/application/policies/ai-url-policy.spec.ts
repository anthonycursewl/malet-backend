import { BadRequestException } from '@nestjs/common';
import { AiUrlPolicy } from 'src/context/ai/application/policies/ai-url-policy';

function policy(options: {
  allowInsecureBaseUrl?: boolean;
  allowPrivateBaseUrl?: boolean;
}) {
  return new AiUrlPolicy({
    allowInsecureBaseUrl: options.allowInsecureBaseUrl ?? false,
    allowPrivateBaseUrl: options.allowPrivateBaseUrl ?? false,
  } as any);
}

describe('AiUrlPolicy', () => {
  it('accepts a public https URL', () => {
    expect(policy({}).resolve('openai', 'https://api.openai.com/v1', '')).toBe(
      'https://api.openai.com/v1',
    );
  });

  it('rejects public http URLs by default', () => {
    expect(() =>
      policy({}).resolve('openai', 'http://api.openai.com/v1', ''),
    ).toThrow(BadRequestException);
  });

  it('allows localhost only when private URLs are enabled', () => {
    expect(() =>
      policy({}).resolve('ollama', 'http://localhost:11434/v1', ''),
    ).toThrow(BadRequestException);

    expect(
      policy({ allowPrivateBaseUrl: true }).resolve(
        'ollama',
        'http://localhost:11434/v1',
        '',
      ),
    ).toBe('http://localhost:11434/v1');
  });

  it('rejects private network ranges unless explicitly enabled', () => {
    expect(() =>
      policy({}).resolve('custom', 'https://192.168.1.10/v1', ''),
    ).toThrow(BadRequestException);

    expect(
      policy({ allowPrivateBaseUrl: true }).resolve(
        'custom',
        'https://192.168.1.10/v1',
        '',
      ),
    ).toBe('https://192.168.1.10/v1');
  });
});
