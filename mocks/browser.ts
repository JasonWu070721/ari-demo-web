import { setupWorker } from "msw/browser";
import { initializeDatabase } from "./database";
import { handlers } from "./handlers";

export const worker = setupWorker(...handlers);
let starting: Promise<boolean> | undefined;

async function startControlledWorker() {
  const serviceWorkers = navigator.serviceWorker;
  const script = new URL("/mockServiceWorker.js", location.origin).href;
  const registration = await serviceWorkers.register(script);
  const installing =
    registration.installing ?? registration.waiting ?? registration.active;
  if (installing) {
    await new Promise<void>((resolve) => {
      const changed = () => {
        if (
          installing.state === "activated" ||
          installing.state === "redundant"
        ) {
          installing.removeEventListener("statechange", changed);
          resolve();
        }
      };
      installing.addEventListener("statechange", changed);
      changed();
    });
  }
  // An active registration may belong to a previous document. An uncontrolled
  // static page would send its first /api/v1 request to the file server.
  const retryKey = "ari-demo-worker-reload";
  if (serviceWorkers.controller?.scriptURL !== script) {
    if (sessionStorage.getItem(retryKey) === location.href) {
      sessionStorage.removeItem(retryKey);
      throw new Error("The service worker could not control this page.");
    }
    sessionStorage.setItem(retryKey, location.href);
    location.reload();
    return false;
  }
  await worker.start({
    onUnhandledFrame: "bypass",
    quiet: true,
  });
  try {
    sessionStorage.removeItem(retryKey);
  } catch {
    // A controlled page can still use the in-memory demo when storage is restricted.
  }
  return true;
}

export function startMockWorker() {
  // Also enabled in a production build: this repository is an interactive demo.
  // Await this singleton before mounting components that make API requests.
  starting ??= initializeDatabase().then(startControlledWorker);
  return starting;
}
