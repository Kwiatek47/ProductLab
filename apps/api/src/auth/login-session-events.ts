import { Injectable } from '@nestjs/common';

type Listener = (loginSessionId: string) => void;

/**
 * Tells other modules that a login session ended (logout or a new login
 * with the same cookie). The realtime gateway closes the sockets of it.
 */
@Injectable()
export class LoginSessionEvents {
  private readonly listeners: Listener[] = [];

  onEnded(listener: Listener): void {
    this.listeners.push(listener);
  }

  ended(loginSessionId: string): void {
    for (const listener of this.listeners) listener(loginSessionId);
  }
}
