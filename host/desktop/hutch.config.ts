export default {
  scripts: {
    install: ["hutch", "install", "--frozen-lockfile"],
    payload: ["node", "prepare.mjs"],
    dev: ["hutch", "electrobun", "dev"],
    build: ["hutch", "electrobun", "build", "--env=stable"],
  },
  electrobun: {
    version: "2.0.8",
  },
};
