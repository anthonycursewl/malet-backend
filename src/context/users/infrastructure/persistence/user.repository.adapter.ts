import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { User } from '../../domain/entities/user.entity';
import {
  UpdateUserProfileParams,
  UserRepository,
} from '../../domain/ports/out/user.repository';
import { PrismaService } from 'src/prisma.service';

@Injectable()
export class UserRepositoryAdapter implements UserRepository {
  constructor(private readonly prisma: PrismaService) {}

  async save(user: User): Promise<User> {
    const { verification_type: _verification_type, ...createData } =
      user.toPrimitives();
    const userPrimitives = await this.prisma.user.upsert({
      where: {
        id: user.getId(),
      },
      update: {
        name: user.getName(),
        username: user.getUsername(),
        password: user.getPassword(),

        banner_url: user.getBannerUrl(),
        google_id: user.getGoogleId(),
      },

      create: createData,
      include: {
        verification_type: {
          select: { id: true, type: true, icon_url: true },
        },
      },
    });
    return User.fromPrimitives(userPrimitives);
  }

  async login({
    email,
    password,
  }: {
    email: string;
    password: string;
  }): Promise<User> {
    const user = await this.prisma.user.findFirst({
      where: {
        email,
        deleted_at: null,
      },
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        created_at: true,
        password: true,
        google_id: true,
        avatar_url: true,
        banner_url: true,
        verified: true,
        verification_type_id: true,
        email_verified: true,
        email_verified_at: true,
        verification_type: {
          select: { id: true, type: true, icon_url: true },
        },
      },
    });

    if (!user) {
      throw new NotFoundException('Usuario no encontrado');
    }

    // ufp = User From Primitives
    const ufp = User.fromPrimitives({
      ...user,
      password: user.password || undefined,
      google_id: user.google_id || undefined,
    });

    const isPasswordValid = await ufp.comparePassword(password);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Credenciales invalidas');
    }

    return ufp;
  }

  async findByEmail(email: string): Promise<User | null> {
    const user = await this.prisma.user.findFirst({
      where: {
        email,
        deleted_at: null,
      },
      select: {
        id: true,
        name: true,
        username: true,
        avatar_url: true,
        banner_url: true,
        created_at: true,
        email: true,
        verified: true,
        email_verified: true,
        email_verified_at: true,
        google_id: true,
        verification_type: {
          select: {
            id: true,
            type: true,
            icon_url: true,
          },
        },
      },
    });

    if (!user) {
      return null;
    }

    return User.fromPrimitives({
      ...user,
      password: '',
      google_id: user.google_id || undefined,
    });
  }

  async findById(id: string): Promise<User | null> {
    const user = await this.prisma.user.findFirst({
      where: {
        id,
        deleted_at: null,
      },
      select: {
        id: true,
        name: true,
        username: true,
        email: true,
        created_at: true,
        password: true,
        google_id: true,
        avatar_url: true,
        banner_url: true,
        verified: true,
        verification_type_id: true,
        email_verified: true,
        email_verified_at: true,
        verification_type: {
          select: { id: true, type: true, icon_url: true },
        },
      },
    });

    if (!user) {
      return null;
    }

    return User.fromPrimitives({
      ...user,
      password: user.password || undefined,
      google_id: user.google_id || undefined,
    });
  }

  async updateProfile(params: UpdateUserProfileParams): Promise<User> {
    const updateData: any = {};

    if (params.name !== undefined) updateData.name = params.name;
    if (params.username !== undefined) updateData.username = params.username;
    if (params.avatarUrl !== undefined)
      updateData.avatar_url = params.avatarUrl;
    if (params.bannerUrl !== undefined)
      updateData.banner_url = params.bannerUrl;

    const updatedUser = await this.prisma.user.update({
      where: {
        id: params.userId,
      },
      select: {
        id: true,
        name: true,
        username: true,
        avatar_url: true,
        banner_url: true,
        created_at: true,
        email: true,
        verified: true,
        email_verified: true,
        email_verified_at: true,
        google_id: true,
        verification_type: {
          select: {
            id: true,
            type: true,
            icon_url: true,
          },
        },
      },
      data: updateData,
    });

    return User.fromPrimitives({
      ...updatedUser,
      password: '',
      google_id: updatedUser.google_id || undefined,
    });
  }

  async findByUsername(
    username: string,
    onlyUsername: boolean = false,
  ): Promise<User | string | null> {
    const select = onlyUsername
      ? {
          username: true,
        }
      : {
          id: true,
          name: true,
          username: true,
          avatar_url: true,
          banner_url: true,
          created_at: true,
          email: true,
          verified: true,
          email_verified: true,
          email_verified_at: true,

          verification_type_id: true,
          verification_type: {
            select: { id: true, type: true, icon_url: true },
          },
          google_id: true,
        };

    const user = await this.prisma.user.findFirst({
      where: {
        username: { equals: username, mode: 'insensitive' as const },
        deleted_at: null,
      },
      select: select,
    });

    if (!user) {
      return null;
    }

    if (onlyUsername) {
      return user.username;
    }

    return User.fromPrimitives({ ...user, password: '' });
  }

  /**
   * Marca el email de un usuario como verificado
   */
  async verifyEmail(userId: string): Promise<void> {
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        email_verified: true,
        email_verified_at: new Date(),
      },
    });
  }
}
