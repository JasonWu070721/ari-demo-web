import { http, HttpResponse, type HttpResponseResolver } from "msw";
import { flushDatabase, initializeDatabase, refreshDatabase } from "./database";

import { authorizeRequest } from "./access";

let queue: Promise<unknown> = Promise.resolve();

function persist(resolver: HttpResponseResolver): HttpResponseResolver {
  return async (info) => {
    const run = async (): Promise<Response | undefined> => {
      try {
        await initializeDatabase();
        await refreshDatabase();
        const denied = await authorizeRequest(info.request);
        if (denied) return denied;
        const response = (await resolver(info)) as Response | undefined;
        await flushDatabase();
        if (
          info.request.method !== "GET" &&
          response?.ok &&
          typeof window !== "undefined" &&
          typeof BroadcastChannel !== "undefined"
        ) {
          const channel = new BroadcastChannel("ari-demo-workspace");
          channel.postMessage("changed");
          channel.close();
        }
        return response;
      } catch (error) {
        return HttpResponse.json(
          {
            message:
              error instanceof Error
                ? error.message
                : "Could not save browser data. Export your template before closing.",
          },
          { status: 507 },
        );
      }
    };
    const exclusive = async (): Promise<Response | undefined> => {
      if (navigator.locks)
        return await navigator.locks.request("ari-demo-workspace-write", run);
      return run();
    };
    const result = queue.then(exclusive, exclusive);
    queue = result.catch(() => {});
    return result;
  };
}

export const mockHttp = Object.fromEntries(
  Object.entries(http).map(([method, factory]) => [
    method,
    (
      path: Parameters<typeof http.get>[0],
      resolver: HttpResponseResolver,
      options: Parameters<typeof http.get>[2],
    ) => factory(path, persist(resolver), options),
  ]),
) as typeof http;
