import { embedText } from "../agent/embeddings.ts";
import { rememberTurn } from "../agent/memory.ts";
import { retryPending } from "./repository.ts";

// Run one scan at a time on the single API instance.
export function startRecovery() {
  async function scan() {
    try {
      await retryPending(embedText, rememberTurn);
    } catch {
      console.warn("Could not scan for pending embeddings or memories.");
    } finally {
      setTimeout(scan, 60_000).unref();
    }
  }
  setTimeout(scan, 60_000).unref();
}
