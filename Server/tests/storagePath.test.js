const assert = require("assert");
const { safeStoragePath } = require("../src/config/storage");

// The class photo that failed for a Rajasthan SATHEE MITRA ("Invalid key").
assert.strictEqual(
  safeStoragePath("class-attendance/2026-12-01/Quantitative-Aptitude/10:30AM–11:30AM-1796103738876.jpeg"),
  "class-attendance/2026-12-01/Quantitative-Aptitude/10-30AM-11-30AM-1796103738876.jpeg"
);
assert.strictEqual(safeStoragePath("mitra-attendance/12/2026-12-01/arrival-1.jpg"), "mitra-attendance/12/2026-12-01/arrival-1.jpg");
assert.strictEqual(safeStoragePath("timetables/HCL SATHEE Jharkhand/svg-1.svg"), "timetables/HCL-SATHEE-Jharkhand/svg-1.svg");
assert.ok(/^[A-Za-z0-9._/-]+$/.test(safeStoragePath("a/₹ 3:00 – 4:00 PM (1HR)/b.jpg")));
console.log("storage path tests passed");
