// Tests start the real command line. It must never read or write the Revim folder of whoever runs them.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const home = fs.mkdtempSync(path.join(os.tmpdir(), "revim-test-home-"));
process.env.REVIM_HOME = home;
process.once("exit", () => fs.rmSync(home, { recursive: true, force: true }));
