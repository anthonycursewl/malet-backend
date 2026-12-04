import {
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Inject,
  Req,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from 'src/auth/jwt-auth.guard';
import {
  DELETE_USER_ACCOUNT_USECASE,
  DeleteUserAccountUseCase,
} from 'src/context/users/domain/ports/in/delete-user-account.usecase';

/**
 * `DELETE /users/me` — borrado de cuenta solicitado desde la app o la web.
 *
 * - Requiere JWT vigente (o token de API no aplicable: el guard JWT exige
 *   sesión de usuario).
 * - Es idempotente: repetir la llamada devuelve 200 con `already_deleted`.
 * - La respuesta 200 no incluye datos personales.
 */
@Controller('users')
export class AccountController {
  constructor(
    @Inject(DELETE_USER_ACCOUNT_USECASE)
    private readonly deleteUserAccount: DeleteUserAccountUseCase,
  ) {}

  @Delete('me')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  async deleteMe(@Req() req: any) {
    return this.deleteUserAccount.execute(req.user.userId);
  }
}
