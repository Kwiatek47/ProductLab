import { Injectable, Logger } from '@nestjs/common';
import { AuthService } from '../auth/auth.service';
import { Cache } from '../cache/cache';
import { CacheGroup, userCacheKeys } from '../cache/cache-keys';
import { HarnessService } from '../harness/harness.service';
import { SessionClock } from '../harness/session-clock';
import { SessionsService } from '../sessions/sessions.service';
import { UsersService } from '../users/users.service';

/** Account delete across the modules that hold user data (spec 001/R9, R12). */
@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    private readonly users: UsersService,
    private readonly auth: AuthService,
    private readonly sessions: SessionsService,
    private readonly harness: HarnessService,
    private readonly sessionClock: SessionClock,
    private readonly cache: Cache,
  ) {}

  /**
   * Deletes the user with all their data in PostgreSQL first (409 for the
   * only admin), then stops their live sessions and session timers, deletes the live state
   * in Redis, ends every login session, which closes the sockets, and deletes the user's cache entries
   * and the admin task lists, whose session counts and average scores change.
   */
  async delete(userId: string): Promise<void> {
    const { sessionIds } = await this.users.delete(userId);
    for (const sessionId of sessionIds) {
      this.sessionClock.cancel(sessionId);
      this.harness.stop(sessionId);
    }
    await this.sessions.forgetLiveStates(sessionIds);
    await this.auth.endAllLoginSessions(userId);
    // Last: after the login sessions end, no new request can fill an entry again.
    // The account is gone already, so a cache error must not answer 500; the entries expire within 10 minutes.
    await Promise.all([this.cache.forget(...userCacheKeys(userId)), this.cache.deleteGroup(CacheGroup.adminTasks)]).catch(
      (error: unknown) => {
        this.logger.error(`Cache of user ${userId} not deleted: ${error instanceof Error ? error.message : String(error)}`);
      },
    );
  }
}
