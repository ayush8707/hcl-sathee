const assert = require("assert");
const fs = require("fs");
const path = require("path");

// Tables whose id is GENERATED ALWAYS refuse an id on insert/upsert
// ("cannot insert a non-DEFAULT value into column id"): this broke check-out
// and re-saving a class. No model may copy an existing row's id into a save.
const dir = path.join(__dirname, "..", "src", "Models");
for (const file of fs.readdirSync(dir)) {
  const src = fs.readFileSync(path.join(dir, file), "utf8");
  assert.ok(!/payload\.id\s*=\s*existing\.id/.test(src), `${file} sends an existing row's id back to the database`);
}
console.log("no id resend tests passed");
