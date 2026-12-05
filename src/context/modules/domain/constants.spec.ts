import {
  AVAILABLE_MODULES,
  MODULE_KEYS,
  findAvailableModule,
} from './constants';

describe('module catalog', () => {
  it('has no available opt-in modules', () => {
    expect(MODULE_KEYS).toHaveLength(0);
    expect(AVAILABLE_MODULES).toHaveLength(0);
  });

  it('resolves no module for unknown keys', () => {
    expect(findAvailableModule('unknown')).toBeUndefined();
  });
});
