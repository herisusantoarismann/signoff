import { vi } from "vitest";

/**
 * A tiny stand-in for the supabase-js query builder. Every chain records what was asked
 * (table, operation, payload, filters) and resolves through `handler`, so a test can answer
 * per table/operation and later assert on the recorded calls.
 */
export interface QueryState {
  table: string;
  op: "select" | "insert" | "update" | "delete" | "upsert";
  payload?: unknown;
  columns?: string;
  filters: Record<string, unknown>;
  inFilters: Record<string, unknown[]>;
  isFilters: Record<string, unknown>;
  notFilters: Record<string, unknown>;
  gteFilters: Record<string, unknown>;
  ltFilters: Record<string, unknown>;
  orders: string[];
  head?: boolean;
  terminal?: "maybeSingle" | "single" | "many";
}

export type DbResult = { data?: unknown; error?: unknown; count?: number | null };
export type DbHandler = (state: QueryState) => DbResult | Promise<DbResult>;

export function createFakeAdmin(initial?: DbHandler) {
  const calls: QueryState[] = [];
  let handler: DbHandler = initial ?? (() => ({ data: null, error: null }));

  const storageBucket = {
    list: vi.fn(async () => ({ data: [], error: null })),
    remove: vi.fn(async () => ({ data: [], error: null })),
    download: vi.fn(async () => ({ data: null, error: { message: "missing" } })),
    createSignedUrls: vi.fn(async (paths: string[]) => ({
      data: paths.map((p) => ({ path: p, signedUrl: `https://signed.test/${p}` })),
      error: null,
    })),
    createSignedUploadUrl: vi.fn(async (path: string) => ({
      data: { path, token: `tok-${path}`, signedUrl: `https://upload.test/${path}` },
      error: null,
    })),
    uploadToSignedUrl: vi.fn(async () => ({ data: {}, error: null })),
  };

  const rpc = vi.fn(
    async (_fn: string, _args?: unknown) => ({ data: null, error: null }) as DbResult
  );
  const channelSend = vi.fn(async () => "ok");
  const channel = vi.fn(() => ({ httpSend: channelSend }));
  const removeChannel = vi.fn(async () => "ok");
  const authAdmin = { deleteUser: vi.fn(async () => ({ data: {}, error: null })) };

  const from = vi.fn((table: string) => {
    const state: QueryState = {
      table,
      op: "select",
      filters: {},
      inFilters: {},
      isFilters: {},
      notFilters: {},
      gteFilters: {},
      ltFilters: {},
      orders: [],
    };
    const run = (terminal: QueryState["terminal"]) => {
      state.terminal = terminal;
      calls.push(state);
      return Promise.resolve(handler(state));
    };
    const chain: Record<string, unknown> = {
      select: (cols?: string, opts?: { head?: boolean }) => {
        state.columns = cols;
        if (opts?.head) state.head = true;
        return chain;
      },
      insert: (payload: unknown) => ((state.op = "insert"), (state.payload = payload), chain),
      upsert: (payload: unknown) => ((state.op = "upsert"), (state.payload = payload), chain),
      update: (payload: unknown) => ((state.op = "update"), (state.payload = payload), chain),
      delete: () => ((state.op = "delete"), chain),
      eq: (c: string, v: unknown) => ((state.filters[c] = v), chain),
      neq: () => chain,
      in: (c: string, v: unknown[]) => ((state.inFilters[c] = v), chain),
      is: (c: string, v: unknown) => ((state.isFilters[c] = v), chain),
      not: (c: string, _op: string, v: unknown) => ((state.notFilters[c] = v), chain),
      gte: (c: string, v: unknown) => ((state.gteFilters[c] = v), chain),
      gt: (c: string, v: unknown) => ((state.gteFilters[`>${c}`] = v), chain),
      lt: (c: string, v: unknown) => ((state.ltFilters[c] = v), chain),
      lte: (c: string, v: unknown) => ((state.ltFilters[`<=${c}`] = v), chain),
      order: (c: string) => (state.orders.push(c), chain),
      limit: () => chain,
      range: () => chain,
      maybeSingle: () => run("maybeSingle"),
      single: () => run("single"),
      then: (res: (v: unknown) => void, rej: (e: unknown) => void) => run("many").then(res, rej),
    };
    return chain;
  });

  const client = {
    from,
    rpc,
    channel,
    removeChannel,
    auth: { admin: authAdmin },
    storage: { from: vi.fn(() => storageBucket) },
  };

  return {
    client,
    calls,
    storageBucket,
    rpc,
    channel,
    channelSend,
    authAdmin,
    setHandler(next: DbHandler) {
      handler = next;
    },
    /** Calls recorded for one table, optionally one operation. */
    callsFor(table: string, op?: QueryState["op"]) {
      return calls.filter((c) => c.table === table && (!op || c.op === op));
    },
    reset() {
      calls.length = 0;
      handler = () => ({ data: null, error: null });
    },
  };
}

export type FakeAdmin = ReturnType<typeof createFakeAdmin>;

/** Builds a table/op router: `route({ "projects:select": {...}, "pins": fn })`. */
export function routeDb(map: Record<string, DbResult | DbHandler>): DbHandler {
  return (state) => {
    const entry = map[`${state.table}:${state.op}`] ?? map[state.table];
    if (!entry) return { data: state.terminal === "many" ? [] : null, error: null };
    return typeof entry === "function" ? entry(state) : entry;
  };
}
