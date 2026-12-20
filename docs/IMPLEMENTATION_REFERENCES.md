# Implementation References

These official references informed the authentication implementation:

- Better Auth + Drizzle adapter (MySQL provider, schema generation): https://www.better-auth.com/docs/adapters/drizzle
- Better Auth Express integration (mounting handler before body parsing and session lookup): https://www.better-auth.com/docs/integrations/express
- Better Auth database schema and `additionalFields` (server-owned role with `input: false`): https://www.better-auth.com/docs/concepts/database
- Better Auth server API (forwarding sign-up response cookies with `returnHeaders`): https://www.better-auth.com/docs/concepts/api

The current app is a project preview demo, not an AWS deployment. The target AWS plan and missing-credential boundary are documented in `AWS_ARCHITECTURE.md`.
