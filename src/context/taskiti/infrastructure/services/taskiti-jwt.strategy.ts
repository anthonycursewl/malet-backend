import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { PrismaService } from 'src/prisma.service';

@Injectable()
export class TaskitiJwtStrategy extends PassportStrategy(
  Strategy,
  'taskiti-jwt',
) {
  constructor(
    configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET_TASKITI_APP'),
    });
  }

  async validate(payload: any) {
    if (payload.source !== 'taskiti' || !payload.sub) {
      throw new UnauthorizedException('Invalid token source');
    }

    const user = await this.prisma.user.findFirst({
      where: { id: payload.sub, deleted_at: null },
      select: { id: true, email: true, name: true },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    return { userId: user.id, email: user.email, name: user.name };
  }
}
