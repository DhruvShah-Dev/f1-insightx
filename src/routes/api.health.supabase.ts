import { createFileRoute } from "@tanstack/react-router";

/** Used by the heartbeat workflow and the release checklist. Reads one public row. */
export const Route = createFileRoute("/api/health/supabase")({
  server: {
    handlers: {
      GET: async () => {
        const reply = (ok: boolean) =>
          Response.json(
            { ok, source: "supabase", timestamp: new Date().toISOString() },
            { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
          );
        try {
          const { serverClient } = await import("@/lib/f1.server");
          const { data, error } = await serverClient().from("races").select("id").limit(1);
          return reply(!error && data.length > 0);
        } catch {
          return reply(false);
        }
      },
    },
  },
});
