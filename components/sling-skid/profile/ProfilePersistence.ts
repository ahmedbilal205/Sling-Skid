export interface ProfileStorage { load(): Promise<string | null>; save(value: string): Promise<void> }

/** A single writer and one replaceable pending snapshot keep saves ordered and bounded. */
export class ProfilePersistence {
  private pending: string | null = null;
  private writing: Promise<void> | null = null;
  constructor(private storage: ProfileStorage, private onError: (error: unknown) => void = () => {}) {}
  async load() { try { return await this.storage.load(); } catch (error) { this.onError(error); return null; } }
  save(value: string) {
    this.pending = value;
    if (!this.writing) this.writing = this.drain().finally(() => {
      this.writing = null;
      if (this.pending !== null) void this.save(this.pending);
    });
    return this.writing;
  }
  private async drain() {
    while (this.pending !== null) {
      const next = this.pending; this.pending = null;
      try { await this.storage.save(next); } catch (error) { this.onError(error); }
    }
  }
}
