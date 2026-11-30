const os = require("os");
const path = require("path");
const { Worker } = require("worker_threads");

/**
 * A small pool of worker threads for bcrypt. With many people logging in at
 * once (e.g. 200 SATHEE MITRAs at 9 AM), checking passwords on the main
 * thread froze the whole server; here they run alongside it, one per CPU.
 */
const SIZE = Math.max(2, Math.min(4, (os.availableParallelism?.() ?? os.cpus().length) || 1));
const workers = [];
const idle = [];
const queue = [];
const pending = new Map();
let nextId = 1;

const spawn = () => {
  const worker = new Worker(path.join(__dirname, "passwordWorker.js"));
  // Idle workers must not keep the process alive (e.g. when Render stops the
  // server); a worker holds it open only while a job runs.
  worker.unref();
  worker.on("message", ({ id, result, error }) => {
    const job = pending.get(id);
    pending.delete(id);
    worker.busyWith = null;
    worker.unref();
    if (job) (error ? job.reject(new Error(error)) : job.resolve(result));
    runNext(worker);
  });
  worker.on("error", (err) => {
    // Fail its job and replace the worker so the pool keeps working.
    const job = worker.busyWith && pending.get(worker.busyWith);
    if (job) {
      pending.delete(worker.busyWith);
      job.reject(err);
    }
    const i = workers.indexOf(worker);
    if (i >= 0) workers.splice(i, 1);
    const j = idle.indexOf(worker);
    if (j >= 0) idle.splice(j, 1);
    spawn();
  });
  workers.push(worker);
  idle.push(worker);
  return worker;
};

const runNext = (worker) => {
  const job = queue.shift();
  if (!job) {
    idle.push(worker);
    return;
  }
  worker.busyWith = job.id;
  worker.ref();
  worker.postMessage(job.message);
};

const run = (message) =>
  new Promise((resolve, reject) => {
    if (!workers.length) for (let i = 0; i < SIZE; i += 1) spawn();
    const id = nextId++;
    pending.set(id, { resolve, reject });
    const job = { id, message: { id, ...message } };
    const worker = idle.shift();
    if (worker) {
      worker.busyWith = id;
      worker.ref();
      worker.postMessage(job.message);
    } else {
      queue.push(job);
    }
  });

const hashInPool = (password, rounds) => run({ op: "hash", password, rounds });
const compareInPool = (password, hash) => run({ op: "compare", password, hash });

module.exports = { hashInPool, compareInPool, POOL_SIZE: SIZE };
