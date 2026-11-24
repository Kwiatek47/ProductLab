import { OnGatewayConnection, OnGatewayInit, WebSocketGateway } from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Authenticated, AuthService } from '../auth/auth.service';
import { LoginSessionEvents } from '../auth/login-session-events';

/** Data the gateway keeps on each socket. */
export interface SocketData {
  auth: Authenticated;
}

export type AuthenticatedSocket = Socket<
  Record<string, never>,
  Record<string, never>,
  Record<string, never>,
  SocketData
>;

const unauthorized = { code: 'UNAUTHORIZED', message: 'Login required' } as const;

/**
 * The one Socket.IO entry point (docs/api.md, "WebSocket API").
 * A connection needs the same login cookie as REST (spec 001/R7).
 * Logout closes the connections of that login session (spec 001/R5).
 * Session events are added by later tickets (T05).
 */
@WebSocketGateway()
export class RealtimeGateway implements OnGatewayInit<Server>, OnGatewayConnection<AuthenticatedSocket> {
  constructor(
    private readonly authService: AuthService,
    private readonly loginSessionEvents: LoginSessionEvents,
  ) {}

  afterInit(server: Server): void {
    server.use((socket, next) => {
      this.authService
        .authenticate(socket.handshake.headers.cookie)
        .then((auth) => {
          if (!auth) {
            next(Object.assign(new Error(unauthorized.message), { data: unauthorized }));
            return;
          }
          (socket.data as SocketData).auth = auth;
          next();
        })
        .catch((error: unknown) => next(error instanceof Error ? error : new Error(String(error))));
    });

    this.loginSessionEvents.onEnded((loginSessionId) => {
      server.to(roomOf(loginSessionId)).disconnectSockets(true);
    });
  }

  async handleConnection(socket: AuthenticatedSocket): Promise<void> {
    const { loginSessionId } = socket.data.auth;
    await socket.join(roomOf(loginSessionId));
    // A logout between the handshake and the join did not reach this socket.
    if (!(await this.authService.isLoginSessionActive(loginSessionId))) {
      socket.disconnect(true);
    }
  }
}

function roomOf(loginSessionId: string): string {
  return `login-session:${loginSessionId}`;
}
