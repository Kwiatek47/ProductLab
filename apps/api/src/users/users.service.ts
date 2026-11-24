import { ConflictException, Injectable } from '@nestjs/common';
import { Language, Prisma, Role, User } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/** What the API shows about a user. Never contains the password hash. */
export interface PublicUser {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  defaultLanguage: Language;
}

export interface NewUser {
  email: string;
  passwordHash: string;
  displayName: string;
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  /** Creates a user with role USER and language PL. Throws 409 when the email is taken. */
  async create(data: NewUser): Promise<User> {
    try {
      return await this.prisma.user.create({ data: { ...data, email: normalizeEmail(data.email) } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Email is already taken');
      }
      throw error;
    }
  }

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email: normalizeEmail(email) } });
  }

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }
}

/** Emails are stored in lower case, so they are unique without regard to letter case. */
export function normalizeEmail(email: string): string {
  return email.toLowerCase();
}

export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    defaultLanguage: user.defaultLanguage,
  };
}
