import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { db, pool } from "./database.js";
import { authSchema } from "./schema.js";

const trustedOrigins = [
  process.env.BETTER_AUTH_URL,
  process.env.TRUSTED_ORIGIN,
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  process.env.NODE_ENV !== "production" && process.env.PORT ? `http://127.0.0.1:${process.env.PORT}` : undefined,
].filter((origin): origin is string => Boolean(origin));

const secret = process.env.BETTER_AUTH_SECRET;
if (!secret && process.env.NODE_ENV === "production") {
  throw new Error("BETTER_AUTH_SECRET must be configured for production.");
}

export const auth = betterAuth({
  appName: "Blanket Run",
  baseURL: process.env.BETTER_AUTH_URL ?? "http://localhost:3000",
  basePath: "/api/auth",
  trustedOrigins,
  secret: secret ?? "blanket-run-preview-only-secret-change-before-production-0001",
  database: drizzleAdapter(db, { provider: "mysql", schema: authSchema }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    autoSignIn: true,
  },
  user: {
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "volunteer",
        input: false,
      },
    },
  },
  advanced: {
    trustedProxyHeaders: true,
    defaultCookieAttributes: {
      sameSite: "none",
      secure: true,
      httpOnly: true,
    },
  },
  databaseHooks: {
    user: {
      create: {
        before: async (newUser) => {
          if (newUser.role !== "volunteer" && newUser.role !== "shelter" && newUser.role !== "admin") {
            return { data: { ...newUser, role: "volunteer" } };
          }
          return { data: newUser };
        },
      },
    },
  },
});

export { pool };
