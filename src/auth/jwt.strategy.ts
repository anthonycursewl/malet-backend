import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from 'src/prisma.service';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET'),
    });
  }

  async validate(payload: any) {
    if (!payload?.sub) {
      throw new UnauthorizedException('Not allowed. M-Unauthorized');
    }

    // El token puede seguir firmado y vigente después de eliminar la cuenta:
    // se comprueba en cada petición que el usuario siga activo.
    const user = await this.prisma.user.findFirst({
      where: { id: payload.sub, deleted_at: null },
      select: { id: true, email: true },
    });

    if (!user) {
      throw new UnauthorizedException('Not allowed. M-Unauthorized');
    }

    return { userId: user.id, email: user.email };
  }
}
