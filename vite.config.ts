/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from "vitest/config";
import react from "@vitejs/plugin-react";

/**
 * Serve api/pincode.ts on the local dev server, the way Vercel serves it live.
 * Plain `vite` doesn't run the api/ functions, so on localhost the pincode
 * lookup got the file's source back and City/State never filled in — the
 * one difference between testing locally and the live site. Only this
 * function: api/parse* needs the Anthropic key, which stays on Vercel.
 */
function localPincodeApi(): Plugin {
  return {
    name: "local-pincode-api",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/api/pincode", async (req, res) => {
        const url = new URL(req.url ?? "", "http://localhost");
        const { default: handler } = await server.ssrLoadModule("/api/pincode.ts");
        const reply = {
          status(code: number) {
            res.statusCode = code;
            return reply;
          },
          json(body: unknown) {
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify(body));
            return reply;
          },
        };
        await handler({ method: req.method, query: Object.fromEntries(url.searchParams) }, reply);
      });
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), localPincodeApi()],
  test: {
    globals: true,
    environment: "node",
  },
});
