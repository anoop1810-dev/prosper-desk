import type { Plan, Position, Settings, Trade } from "../engine/types";

export type Review = { id: string; createdAt: number; author: string; text: string; tradeCount: number };

/** Everything the app saves. One JSON file today, swappable later. */
export type State = {
  version: 1;
  settings: Settings;
  plans: Plan[];
  positions: Position[];
  trades: Trade[];
  reviews: Review[];
  demo: {
    date: string; // the demo "today" (fixed once created, so data stays the same)
    salt: number;
    clock: number; // demo time, unix ms. You move it with "Next candle".
  };
  /** last candle (unix ms) we processed per symbol, so each candle is handled once */
  processed: Record<string, number>;
  createdAt: number;
};

/** The storage interface. Swap JsonFileStore for a database by writing a new class. */
export interface Store {
  read(): Promise<State>;
  /** Change the state inside `fn`, then it saves. Calls never overlap. */
  update<T>(fn: (s: State) => T | Promise<T>): Promise<T>;
  reset(next: State): Promise<void>;
}
