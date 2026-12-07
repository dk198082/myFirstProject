import path from "node:path";
import fs from "node:fs";
import express, { type Express } from "express";
import cors from "cors";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";
import { localPool } from "./lib/localDb";

const app: Express = express();

// Trust the reverse proxy in front of this app (Replit's in dev, Azure App
// Service/Container Apps' in production) so secure cookies and the forwarded
// protocol/IP are handled correctly.
app.set("trust proxy", 1);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(cors());
// The calendar-report email route posts a base64-encoded PDF (~0.5–4 MB) so we
// raise the JSON limit to 5 MB. All other routes stay well under this threshold
// and Zod schema validation still guards what each handler actually accepts.
app.use(express.json({ limit: "5mb" }));
app.use(express.urlencoded({ extended: true }));

const PgSession = connectPgSimple(session);
const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("SESSION_SECRET must be set in production");
  }
  logger.warn(
    "SESSION_SECRET is not set; using an insecure development-only secret. Set SESSION_SECRET before deploying.",
  );
}
app.use(
  session({
    // The "sessions" table is provisioned out of band (see repl docs), so we do
    // not let connect-pg-simple create it — its bundled table.sql is not available
    // after esbuild bundling. The table needs columns sid (PK), sess (jsonb),
    // expire, plus an index on expire, in every environment (dev and production).
    store: new PgSession({
      pool: localPool,
      tableName: "sessions",
      createTableIfMissing: false,
    }),
    secret: sessionSecret ?? "insecure-dev-session-secret",
    resave: false,
    saveUninitialized: false,
    // Refresh the cookie expiry on every request so active users are never
    // logged out; only 30 days of inactivity ends a session.
    rolling: true,
    cookie: {
      httpOnly: true,
      maxAge: 1000 * 60 * 60 * 24 * 30,
      // Development: the app is used inside the Replit preview iframe, where
      // the browser treats it as third-party and withholds SameSite=Lax
      // cookies. SameSite=None (which requires Secure) lets the embedded
      // preview send the session cookie. The dev domain is always HTTPS via
      // the Replit proxy (trust proxy is enabled above).
      // Production: keep the stricter Lax + auto-secure behavior.
      ...(process.env.NODE_ENV === "production"
        ? { secure: "auto" as const, sameSite: "lax" as const }
        : { secure: true, sameSite: "none" as const }),
    },
  }),
);

app.use("/api", router);
// AZURE: no router mounted above 404s an unmatched path itself, so without
// this, an unknown /api/* path would fall through into the SPA static
// fallbacks below (once STATIC_DIR serving is added for Azure) and wrongly
// return 200 with index.html instead of 404.
app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not found" });
});

// AZURE: in the single-container deployment this process serves both built
// SPAs (field-service-schedule-board at "/", pro-forma-service-invoice at
// "/invoice") alongside the API. STATIC_DIR is only set in that deployment;
// locally/on Replit each frontend is served by its own Vite dev server on its
// own port, so this whole block is a no-op there.
const staticDir = process.env.STATIC_DIR;
if (staticDir) {
  // pro-forma-service-invoice is mounted at the more specific "/invoice" path
  // first, so its static files and SPA fallback are matched before the
  // schedule-board's root-level fallback would otherwise swallow them.
  const invoiceDir = path.join(staticDir, "invoice");
  const invoiceIndexHtml = path.join(invoiceDir, "index.html");
  if (!fs.existsSync(invoiceIndexHtml)) {
    throw new Error(`STATIC_DIR is set but "${invoiceIndexHtml}" does not exist. Did the pro-forma-service-invoice build run?`);
  }
  app.use("/invoice", express.static(invoiceDir));
  // AZURE: this app uses Express 5 (path-to-regexp v8), which rejects a bare
  // "*" wildcard route ("Missing parameter name") — it must be named.
  app.get("/invoice/*splat", (_req, res) => {
    res.sendFile(invoiceIndexHtml);
  });

  const scheduleBoardIndexHtml = path.join(staticDir, "index.html");
  if (!fs.existsSync(scheduleBoardIndexHtml)) {
    throw new Error(`STATIC_DIR is set but "${scheduleBoardIndexHtml}" does not exist. Did the field-service-schedule-board build run?`);
  }
  app.use(express.static(staticDir));
  app.get("/*splat", (_req, res) => {
    res.sendFile(scheduleBoardIndexHtml);
  });
}

export default app;
