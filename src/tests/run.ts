// Entry point for `npm test`.
//
// server.ts decides at module scope whether to run the regression suite or to
// start the HTTP server, based on RUN_REGRESSION_TEST. Setting the variable
// here — rather than inline in the npm script — keeps `npm test` working on
// Windows, where npm runs scripts through cmd.exe and `VAR=value cmd` is not
// valid syntax.
process.env.RUN_REGRESSION_TEST = "true";

import("../../server.ts").catch((e) => {
  console.error(e);
  process.exit(1);
});
