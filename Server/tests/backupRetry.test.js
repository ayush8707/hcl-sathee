const assert = require("assert");
const { downloadWithRetry } = require("../scripts/backup-storage");
const noWait = async () => {};
(async () => {
  // Two passing errors, then the file: it is copied.
  let calls = 0;
  const flaky = { download: async () => (++calls < 3 ? { data: null, error: { message: "Bad Gateway" } } : { data: "blob", error: null }) };
  let out = await downloadWithRetry(flaky, "a.jpg", 4, noWait);
  assert.strictEqual(out.data, "blob"); assert.strictEqual(calls, 3);
  // Always failing (or throwing): gives up after the last attempt with the error.
  calls = 0;
  const down = { download: async () => { calls += 1; throw new Error("Service Unavailable"); } };
  out = await downloadWithRetry(down, "b.jpg", 4, noWait);
  assert.strictEqual(out.error.message, "Service Unavailable"); assert.strictEqual(calls, 4);
  console.log("backup retry tests passed");
})().catch((e) => { console.error(e); process.exit(1); });
