import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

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
  build: {
    target: "es2022",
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
