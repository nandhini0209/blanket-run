# Isolated integration tests

`atomic-reservation.mjs` exercises the live Express API against an ephemeral database. It checks that simultaneous claims for one donation yield exactly one success and one conflict, that the losing volunteer has no pickup, that volunteer/shelter lifecycle permissions are enforced, and that an administrator can release an uncollected reservation back to inventory.

Run from the project root:

```sh
manus-webdev-test run --empty-db --setup "pnpm db:migrate" --server "pnpm dev" -- node tests/atomic-reservation.mjs
```

The test harness creates and discards its own isolated MySQL-compatible database and binds the app to an ephemeral port. Do not run this script directly against the shared managed database or resident preview.
