/** Tells live connections that a room changed. Publish only after the change is committed. */
export class RoomEvents {
  readonly #listeners = new Set<(roomId: string) => void>();

  subscribe(listener: (roomId: string) => void): () => void {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  }

  publish(roomId: string): void {
    for (const listener of this.#listeners) listener(roomId);
  }
}
