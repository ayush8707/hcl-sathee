// Runs in a worker thread: bcrypt work is CPU-heavy (pure JavaScript), so it
// must not run on the main thread or every other request waits behind it.
const { parentPort } = require("worker_threads");
const bcrypt = require("bcryptjs");

parentPort.on("message", async ({ id, op, password, hash, rounds }) => {
  try {
    const result =
      op === "hash" ? await bcrypt.hash(password, rounds) : await bcrypt.compare(password, hash);
    parentPort.postMessage({ id, result });
  } catch (err) {
    parentPort.postMessage({ id, error: err?.message || String(err) });
  }
});
