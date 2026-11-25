import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Language, Prisma, Role, User } from '../generated/prisma/client';
import type { Page, PageQuery } from '../common/pagination';
import { PrismaService } from '../prisma/prisma.service';

/** What the API shows about a user. Never contains the password hash. */
export interface PublicUser {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  defaultLanguage: Language;
}

/** A user as the admin sees it (spec 002/R8). No session content. */
export interface AdminUserView {
  id: string;
  email: string;
  displayName: string;
  role: Role;
  createdAt: string;
  sessionCount: number;
}

export interface NewUser {
  email: string;
  passwordHash: string;
  displayName: string;
}

export interface ProfileChange {
  displayName: string;
  defaultLanguage: Language;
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

  /** Changes the display name and the default conversation language (spec 001/R8). */
  updateProfile(id: string, change: ProfileChange): Promise<User> {
    return this.prisma.user.update({
      where: { id },
      data: { displayName: change.displayName, defaultLanguage: change.defaultLanguage },
    });
  }

  /**
   * Deletes the user. The database deletes their sessions and everything
   * below them in cascade (spec 001/R9). The only admin gets 409 and nothing
   * is deleted (spec 001/R12). Returns the ids of the deleted sessions, so
   * the caller can clean up their live state.
   */
  async delete(id: string): Promise<{ sessionIds: string[] }> {
    return this.prisma.$transaction(async (tx) => {
      // Locks the user and every admin in a fixed order: two admins who delete
      // their accounts at the same time cannot both pass the check.
      const locked = await tx.$queryRaw<{ id: string; role: Role }[]>`
        SELECT id, role FROM "User" WHERE id = ${id} OR role = 'ADMIN' ORDER BY id FOR UPDATE`;
      const user = locked.find((row) => row.id === id);
      if (!user) return { sessionIds: [] };
      if (user.role === 'ADMIN' && locked.filter((row) => row.role === 'ADMIN').length === 1) {
        throw new ConflictException('The only admin cannot delete the account');
      }
      const sessions = await tx.session.findMany({ where: { userId: id }, select: { id: true } });
      await tx.user.delete({ where: { id } });
      return { sessionIds: sessions.map((session) => session.id) };
    });
  }

  /** All users for the admin, oldest first (spec 002/R8). Each with the number of their sessions. */
  async list(query: PageQuery): Promise<Page<AdminUserView>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const [users, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: { _count: { select: { sessions: true } } },
      }),
      this.prisma.user.count(),
    ]);
    return { items: users.map((user) => toAdminUserView(user, user._count.sessions)), total, page, limit };
  }

  /**
   * Sets the role of another user (spec 002/R8). An admin cannot change their
   * own role (409), so the app always keeps at least one admin. The check
   * locks the target, the admin and all admins in the same order as `delete`,
   * and reads the admin's role again under the lock: two admins who take the
   * role from each other at the same time cannot both succeed.
   */
  async changeRole(adminId: string, id: string, role: Role): Promise<AdminUserView> {
    if (id === adminId) throw new ConflictException('An admin cannot change their own role');
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string; role: Role }[]>`
        SELECT id, role FROM "User" WHERE id = ${id} OR id = ${adminId} OR role = 'ADMIN' ORDER BY id FOR UPDATE`;
      if (locked.find((row) => row.id === adminId)?.role !== 'ADMIN') {
        throw new ForbiddenException('Role ADMIN required');
      }
      if (!locked.some((row) => row.id === id)) throw new NotFoundException('User not found');
      const user = await tx.user.update({
        where: { id },
        data: { role },
        include: { _count: { select: { sessions: true } } },
      });
      return toAdminUserView(user, user._count.sessions);
    });
  }
}

function toAdminUserView(user: User, sessionCount: number): AdminUserView {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    createdAt: user.createdAt.toISOString(),
    sessionCount,
  };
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
