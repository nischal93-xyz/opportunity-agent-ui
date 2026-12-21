import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

/** Serves the same handlers as the Vercel functions in `api/` during dev and preview. */
function localApi(): Plugin {
  const load = async (env: Record<string, string>) => {
    const { createHandlers } = await import("./src/server/handlers.ts");
    const { apiMiddleware } = await import("./src/server/node-adapter.ts");
    return apiMiddleware(() => createHandlers({ env: { ...process.env, ...env } }));
  };
  return {
    name: "opportunity-agent-local-api",
    async configureServer(server) {
      server.middlewares.use(await load(loadEnv(server.config.mode, process.cwd(), "")));
    },
    async configurePreviewServer(server) {
      server.middlewares.use(await load(loadEnv("production", process.cwd(), "")));
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE ?? "/",
  plugins: [react(), tailwindcss(), localApi()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  build: {
    target: "es2022",
    // Two chunks are big on purpose and both load lazily, never on first paint:
    // the 1,385-university snapshot (about 225 KB gzipped, fetched when the browser
    // is idle for the palette, Explorer and serverless fallback) and pdf.js (only when
    // a PDF resume is read in the browser). The first paint is about 120 KB gzipped.
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("universities.json")) return "data-universities";
          if (id.includes("node_modules/react")) return "react";
        },
      },
    },
  },
});
