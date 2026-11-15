import { setupWorker } from "msw/browser";
import { initializeDatabase } from "./database";
import { handlers } from "./handlers";

export const worker = setupWorker(...handlers);
let starting: Promise<unknown> | undefined;

export function startMockWorker() {
  // Also enabled in a production build: this repository is an interactive demo.
  // Await this singleton before mounting components that make API requests.
  starting ??= initializeDatabase().then(() =>
    worker.start({ onUnhandledFrame: "bypass", quiet: true }),
  );
  return starting;
}
