export const DELETE_USER_ACCOUNT_USECASE = 'DELETE_USER_ACCOUNT_USECASE';

export interface DeleteUserAccountResult {
  success: true;
  /** `true` cuando la cuenta ya estaba eliminada o no existía. */
  already_deleted: boolean;
}

export interface DeleteUserAccountUseCase {
  execute(userId: string): Promise<DeleteUserAccountResult>;
}
