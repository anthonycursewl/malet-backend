import { AiError } from 'src/context/ai/domain/errors';
import { ToolRegistryService } from 'src/context/ai/application/harness/tool-registry.service';

function tool(name: string, overrides: Record<string, unknown> = {}) {
  return {
    name,
    description: `${name} description`,
    scope: 'read',
    schema: { safeParse: (value: unknown) => ({ success: true, data: value }) },
    parameters: { type: 'object', properties: {} },
    execute: jest.fn(),
    ...overrides,
  };
}

describe('ToolRegistryService', () => {
  it('registers tools and exposes provider schemas', () => {
    const registry = new ToolRegistryService([
      tool('get_accounts') as any,
      tool('get_subscriptions') as any,
    ]);

    expect(registry.list()).toHaveLength(2);
    expect(registry.schemas()).toEqual([
      {
        name: 'get_accounts',
        description: 'get_accounts description',
        parameters: { type: 'object', properties: {} },
      },
      {
        name: 'get_subscriptions',
        description: 'get_subscriptions description',
        parameters: { type: 'object', properties: {} },
      },
    ]);
  });

  it('rejects duplicate tool names', () => {
    expect(
      () =>
        new ToolRegistryService([
          tool('get_accounts') as any,
          tool('get_accounts') as any,
        ]),
    ).toThrow('Duplicate AI tool name: get_accounts');
  });

  it('throws a domain error when arguments are invalid', () => {
    const registry = new ToolRegistryService([
      tool('get_accounts', {
        schema: {
          safeParse: () => ({
            success: false,
            error: { issues: [{ path: ['take'], message: 'Expected number' }] },
          }),
        },
      }) as any,
    ]);

    expect(() =>
      registry.parseInput(registry.get('get_accounts') as any, {}),
    ).toThrow(AiError);
    expect(() =>
      registry.parseInput(registry.get('get_accounts') as any, {}),
    ).toThrow('take: Expected number');
  });
});
