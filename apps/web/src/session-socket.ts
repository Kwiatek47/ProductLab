import { io } from 'socket.io-client';

/** An error acknowledgement of a client event (docs/api.md, "Error codes"). */
export class SocketError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

type Ack<T> = { ok: true; data?: T } | { ok: false; error: { code: string; message: string } };

/** The WebSocket connection of the session screen. Tests replace it with a fake. */
export interface SessionSocket {
  /** Sends a client event and resolves with the acknowledgement data. Rejects with SocketError. */
  request<T>(event: string, payload?: unknown): Promise<T>;
  /** Listens to a server event, or to `connect` and `connect_error`. Returns a function that stops listening. */
  on<T>(event: string, handler: (payload: T) => void): () => void;
  close(): void;
}

/** Opens a Socket.IO connection to the same origin. The login cookie authenticates it. */
export function openSessionSocket(): SessionSocket {
  const socket = io({ withCredentials: true });
  return {
    async request<T>(event: string, payload?: unknown): Promise<T> {
      const ack = (payload === undefined
        ? await socket.emitWithAck(event)
        : await socket.emitWithAck(event, payload)) as Ack<T>;
      if (!ack.ok) throw new SocketError(ack.error.code, ack.error.message);
      return ack.data as T;
    },
    on<T>(event: string, handler: (payload: T) => void): () => void {
      socket.on(event, handler);
      return () => {
        socket.off(event, handler);
      };
    },
    close(): void {
      socket.disconnect();
    },
  };
}
