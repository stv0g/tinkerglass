// The Electrobun release below is the one `pnpm tg dev desktop` and CI build with (host/cli/src/desktop.ts reads it from here).
export default {
  scripts: {
    install: ["hutch", "install", "--frozen-lockfile"],
    dev: ["hutch", "electrobun", "dev"],
    build: ["hutch", "electrobun", "build", "--env=stable"],
  },
  electrobun: {
    version: "2.0.8",
  },
};
