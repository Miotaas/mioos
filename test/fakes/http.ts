import { vi } from "vitest";

type Method = "GET" | "POST" | "DELETE";
export interface FakeRequest {
  method: string;
  url: string;
  headers: Headers;
  body: string;
}
type Handler = (request: FakeRequest) => Response;
type Route = readonly [Method, string, Handler];

/**
 * Transport-level fakes exercise the real adapters, including serialization.
 * Exact URLs only. An unmatched request still hits the harness's blocking
 * fetch; it records and fails attempts even if a runtime step catches them.
 * These fakes do not model vendor retries, quotas, timing, or account state.
 */
export function fakeHttp(routes: readonly Route[]) {
  const calls: FakeRequest[] = [];
  const blockedFetch = globalThis.fetch;
  const dispatch: typeof fetch = async (input, init) => {
    const req = new Request(input, init);
    const route = routes.find(([method, url]) => method === req.method && url === req.url);
    if (!route) return blockedFetch(input, init);
    const call = { method: req.method, url: req.url, headers: req.headers, body: await req.text() };
    calls.push(call);
    return route[2](call);
  };
  vi.stubGlobal("fetch", dispatch);
  return calls;
}

export const fakeJson = (body: unknown, status = 200) => Response.json(body, { status });
