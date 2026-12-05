/**
 * Opt-in modules a user can turn on inside the app. The list is the single
 * source of truth the client uses to know which optional features exist and
 * whether each one is enabled. It is currently empty; any key is rejected at
 * runtime until a new module is added.
 */
export const MODULE_KEYS: readonly string[] = [];
export type ModuleKey = string;

export interface AvailableModule {
  key: ModuleKey;
  name: string;
  description: string;
  /** `true` => hidden until the user enables it. */
  opt_in: boolean;
}

export const AVAILABLE_MODULES: readonly AvailableModule[] = [];

export function findAvailableModule(key: string): AvailableModule | undefined {
  return AVAILABLE_MODULES.find((module) => module.key === key);
}
