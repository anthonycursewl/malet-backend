import {
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  canActivate(context: ExecutionContext) {
    // `ApiTokenGuard` ya validó la petición y dejó el usuario en la request.
    const request = context.switchToHttp().getRequest();
    if (request.user?.authType === 'api_token') return true;

    return super.canActivate(context);
  }

  handleRequest(err: any, user: any) {
    if (err || !user) {
      throw err || new UnauthorizedException('Not allowed. M-Unauthorized');
    }
    return user;
  }
}
