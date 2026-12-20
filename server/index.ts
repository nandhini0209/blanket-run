import "./database.js";
import express from "express";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./auth.js";
import { migrate } from "./migrate.js";
import { seedDemoData } from "./services/seed.js";
import { apiRouter } from "./routes/api.js";
import { pool } from "./database.js";

const app = express();
app.disable("x-powered-by");
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});

// Better Auth must receive the raw request stream, before the general JSON body parser.
app.all("/api/auth/*splat", toNodeHandler(auth));
// The API router is mounted after Better Auth, so its JSON parser cannot consume auth request bodies.
app.use("/api", express.json({ limit: "100kb" }), apiRouter);
app.get("/api/health", (_req, res) => res.json({ ok: true }));

async function start() {
  await migrate();
  await seedDemoData();
  const port = Number(process.env.PORT ?? 3000);
  const httpServer = createServer(app);
  if (process.env.NODE_ENV === "production") {
    const staticRoot = resolve(process.cwd(), "dist/client");
    app.use(express.static(staticRoot, { index: false, maxAge: "1h" }));
    app.get("*splat", (req, res, next) => {
      if (req.path.startsWith("/api/") || req.path.startsWith("/manus-storage/")) return next();
      res.sendFile(resolve(staticRoot, "index.html"));
    });
    app.use((_req, res) => res.status(404).json({ error: "Not found." }));
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      configFile: resolve(process.cwd(), "vite.config.ts"),
      server: { middlewareMode: true, hmr: { server: httpServer } },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }
  httpServer.listen(port, "0.0.0.0", () => console.info(`Blanket Run ready on port ${port}; demo mode: ${process.env.APP_DEMO_MODE === "true" && process.env.NODE_ENV !== "production"}`));
  const shutdown = async () => { httpServer.close(); await pool.end(); process.exit(0); };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch(async (error: unknown) => {
  console.error("Blanket Run could not start:", error instanceof Error ? error.message : "unknown error");
  await pool.end();
  process.exit(1);
});
