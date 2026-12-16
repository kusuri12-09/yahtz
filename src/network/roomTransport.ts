export interface OnlineRoom {
  sessionId: string;
  roomId: string;
  reconnectionToken: string;
  state: { snapshot: string };
  onStateChange(callback: (state: { snapshot: string }) => void): unknown;
  onMessage(
    type: "problem" | "chat:message" | "chat:history" | "chat:problem",
    callback: (message: unknown) => void,
  ): unknown;
  onDrop(callback: () => void): unknown;
  onReconnect(callback: () => void): unknown;
  onLeave(callback: (code: number) => void): unknown;
  onError(callback: (code: number, message?: string) => void): unknown;
  send(type: "command" | "chat:send" | "chat:sync", payload: unknown): void;
  leave(consented?: boolean): Promise<unknown>;
  removeAllListeners(): void;
}
