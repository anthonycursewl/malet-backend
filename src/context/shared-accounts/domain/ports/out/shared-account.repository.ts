import { SharedAccount } from '../../entities/shared-account.entity';

export const SHARED_ACCOUNT_REPOSITORY_PORT = Symbol(
  'SHARED_ACCOUNT_REPOSITORY_PORT',
);

export interface GetSharedAccountsOptions {
  take: number;
  cursor?: string;
  account_id?: string;
  /** Búsqueda por nombre, ID de cuenta, teléfono, email o identificación. */
  search?: string;
  user_id: string;
  /** `true` lista únicamente la papelera; por defecto solo las activas. */
  onlyDeleted?: boolean;
}

export interface FindSharedAccountOptions {
  /** Incluye cuentas en la papelera (necesario para restaurar/borrar). */
  includeDeleted?: boolean;
}

export interface SharedAccountRepository {
  save(sharedAccount: SharedAccount): Promise<SharedAccount>;
  findById(
    id: string,
    options?: FindSharedAccountOptions,
  ): Promise<SharedAccount | null>;
  getSharedAccounts(
    options: GetSharedAccountsOptions,
  ): Promise<SharedAccount[]>;
  update(sharedAccount: SharedAccount): Promise<SharedAccount>;
  delete(id: string): Promise<SharedAccount>;
  restore(id: string): Promise<SharedAccount>;
  hardDelete(id: string): Promise<void>;
}
