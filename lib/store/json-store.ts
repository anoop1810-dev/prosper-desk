/**
 * JSON FILE STORE · saves everything to data/store.json on your computer.
 * No database to install. Writes are atomic (temp file + rename) so a crash
 * mid-save can't corrupt the file, and updates run one at a time.
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import type { State, Store } from "./types";

export class JsonFileStore implements Store {
  private chain: Promise<unknown> = Promise.resolve();
  constructor(private file: string, private seed: () => Promise<State>, private migrate: (s: State) => State = (s) => s) {}

  private async load(): Promise<State> {
    try {
      return this.migrate(JSON.parse(await fs.readFile(this.file, "utf8")) as State);
    } catch (e: unknown) {
      const code = (e as NodeJS.ErrnoException)?.code;
      if (code !== "ENOENT") {
        // corrupted file: keep a copy for debugging, start fresh
        await fs.rename(this.file, this.file + `.broken-${Date.now()}`).catch(() => {});
        console.error("[store] data/store.json was unreadable, started fresh. Old copy kept next to it.");
      }
      const s = await this.seed();
      await this.save(s);
      return s;
    }
  }

  private async save(s: State) {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    const tmp = this.file + ".tmp";
    await fs.writeFile(tmp, JSON.stringify(s), "utf8");
    await fs.rename(tmp, this.file);
  }

  read(): Promise<State> {
    return this.enqueue(() => this.load());
  }

  update<T>(fn: (s: State) => T | Promise<T>): Promise<T> {
    return this.enqueue(async () => {
      const s = await this.load();
      const out = await fn(s);
      await this.save(s);
      return out;
    });
  }

  reset(next: State): Promise<void> {
    return this.enqueue(() => this.save(next));
  }

  private enqueue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.chain.then(job, job);
    this.chain = run.catch(() => {});
    return run;
  }
}
