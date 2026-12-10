import { randomUUID } from "expo-crypto";

/** A new random id, for sessions and tabs the phone opens. */
export function generateId(): string {
  return randomUUID();
}
