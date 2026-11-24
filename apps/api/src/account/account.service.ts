import { Injectable } from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import { HarnessService } from '../harness/harness.service';
import { SessionClock } from '../harness/session-clock';
import { SessionsService } from '../sessions/sessions.service';
import { UsersService } from '../users/users.service';

/** Account delete across the modules that hold user data (spec 001/R9, R12). */
@Injectable()
export class AccountService {
  constructor(
    private readonly users: UsersService,
    private readonly auth: AuthService,
    private readonly sessions: SessionsService,
    private readonly harness: HarnessService,
    private readonly sessionClock: SessionClock,
  ) {}

  /**
   * Deletes the user with all their data in PostgreSQL first (409 for the
   * only admin), then stops their live sessions and session timers, deletes the live state in
   * Redis, and ends every login session, which closes the sockets.
   */
  async delete(userId: string): Promise<void> {
    const { sessionIds } = await this.users.delete(userId);
    for (const sessionId of sessionIds) {
      this.sessionClock.cancel(sessionId);
      this.harness.stop(sessionId);
    }
    await this.sessions.forgetLiveStates(sessionIds);
    await this.auth.endAllLoginSessions(userId);
  }
}
