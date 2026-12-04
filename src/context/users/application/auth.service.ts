import { Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import {
  USER_REPOSITORY_PORT,
  UserRepository,
} from '../domain/ports/out/user.repository';
import { User } from '../domain/entities/user.entity';
import { AuthService } from 'src/shared/infrastructure/services/auth.service';

@Injectable()
export class AuthUseCase {
  constructor(
    private readonly authService: AuthService,
    @Inject(USER_REPOSITORY_PORT)
    private readonly userRepository: UserRepository,
  ) {}

  async validate(token: string): Promise<User> {
    let payload: { sub?: string; email?: string; name?: string };

    try {
      payload = await this.authService.validate(token);
    } catch {
      // Firma inválida, token expirado o malformado: nunca un 500.
      throw new UnauthorizedException('Sesión expirada o token inválido.');
    }

    if (!payload?.email) {
      throw new UnauthorizedException('Token inválido.');
    }

    const user = await this.userRepository.findByEmail(payload.email);
    if (!user || user.isDeleted()) {
      // El usuario pudo eliminarse después de emitir el token.
      throw new UnauthorizedException('Usuario no encontrado.');
    }

    return user;
  }
}
