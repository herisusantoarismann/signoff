import type { Instrumentation } from "next";

/**
 * Server error reporting. Every uncaught error in a route handler, server component or server
 * action is logged once as a single JSON line, which Vercel's log view can filter and alert on
 * (search for "signoff_server_error"). No request bodies, cookies or headers are logged, so
 * passcodes, comments and tokens never reach the logs.
 *
 * To forward errors to a hosted tracker later (e.g. Sentry), add it here; nothing else changes.
 */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const error = err as Error & { digest?: string };
  console.error(
    JSON.stringify({
      level: "error",
      event: "signoff_server_error",
      message: error?.message ?? String(err),
      digest: error?.digest,
      // Only the route pattern (e.g. "/r/[token]"), never the real path: /r/<token> contains
      // the share token, which grants access to a project.
      method: request.method,
      routerKind: context.routerKind,
      routePath: context.routePath,
      routeType: context.routeType,
      at: new Date().toISOString(),
    })
  );
};
