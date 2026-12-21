import { isMainThread } from "node:worker_threads";

// The launcher runs the app in a Worker (and starts the native core beside it, which no argument reaches around). The
// same file run by Bun itself (`<bun> bun/index.js status`, what the `tg` script beside it does) is the CLI.
await import(isMainThread ? "../../../cli/src/main.ts" : "./app.ts");
