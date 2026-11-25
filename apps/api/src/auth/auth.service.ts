import { Injectable, UnauthorizedException } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { PublicUser, toPublicUser, UsersService } from '../users/users.service';
import { LoginDto, RegisterDto } from './auth.dto';
import { readLoginSessionId } from './login-cookie';
import { LoginSessionEvents } from './login-session-events';
import { LoginSessionStore } from './login-session.store';

/** A user with a valid login session. */
export interface Authenticated {
  user: PublicUser;
  loginSessionId: string;
}

const wrongCredentials = 'Wrong email or password';

@Injectable()
export class AuthService {
  /** Verified when the email is unknown, so both 401 answers take the same time. */
  private dummyHash: Promise<string> | undefined;

  constructor(
    private readonly users: UsersService,
    private readonly loginSessions: LoginSessionStore,
    private readonly events: LoginSessionEvents,
  ) {}

  /** Creates the user (argon2 hash only) and logs them in. */
  async register(dto: RegisterDto, previousLoginSessionId?: string): Promise<Authenticated> {
    const user = await this.users.create({
      email: dto.email,
      displayName: dto.displayName,
      passwordHash: await hash(dto.password),
    });
    return this.startLoginSession(toPublicUser(user), previousLoginSessionId);
  }

  /** Wrong email and wrong password give the same 401 (spec 001/R3). */
  async login(dto: LoginDto, previousLoginSessionId?: string): Promise<Authenticated> {
    const user = await this.users.findByEmail(dto.email);
    this.dummyHash ??= hash('dummy password for unknown emails');
    const valid = await verify(user?.passwordHash ?? (await this.dummyHash), dto.password);
    if (!user || !valid) {
      throw new UnauthorizedException(wrongCredentials);
    }
    return this.startLoginSession(toPublicUser(user), previousLoginSessionId);
  }

  /** False when the login session was deleted, for example by a logout. */
  isLoginSessionActive(loginSessionId: string): Promise<boolean> {
    return this.loginSessions.exists(loginSessionId);
  }

  async logout(loginSessionId: string | undefined): Promise<void> {
    if (loginSessionId) await this.endLoginSession(loginSessionId);
  }

  /** Ends every login session of the user and closes their sockets (spec 001/R9). */
  async endAllLoginSessions(userId: string): Promise<void> {
    const ids = await this.loginSessions.deleteAllOfUser(userId);
    ids.forEach((id) => this.events.ended(id));
  }

  /**
   * Reads the login session from a Cookie header and extends it.
   * Used by the REST guard and the WebSocket handshake.
   * Returns undefined when there is no valid login session.
   */
  async authenticate(cookieHeader: string | undefined): Promise<Authenticated | undefined> {
    const loginSessionId = readLoginSessionId(cookieHeader);
    if (!loginSessionId) return undefined;
    const userId = await this.loginSessions.touch(loginSessionId);
    if (!userId) return undefined;
    const user = await this.users.findById(userId);
    if (!user) {
      await this.endLoginSession(loginSessionId);
      return undefined;
    }
    return { user: toPublicUser(user), loginSessionId };
  }

  /** A login with the cookie of an existing login session replaces it (spec 001/R4). */
  private async startLoginSession(
    user: PublicUser,
    previousLoginSessionId: string | undefined,
  ): Promise<Authenticated> {
    if (previousLoginSessionId) await this.endLoginSession(previousLoginSessionId);
    const loginSessionId = await this.loginSessions.create(user.id);
    return { user, loginSessionId };
  }

  private async endLoginSession(loginSessionId: string): Promise<void> {
    await this.loginSessions.delete(loginSessionId);
    this.events.ended(loginSessionId);
  }
}
