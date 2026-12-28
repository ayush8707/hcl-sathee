/**
 * "What was taught" for a SATHEE VISHIST session: topic (required), chapter
 * and homework / test given (optional). value = { topicTaught, chapter, homework }.
 */
export default function DiaryFields({ value, onChange, autoFocus = false }) {
  const set = (key) => (e) => onChange({ ...value, [key]: e.target.value.slice(0, 300) });
  const input =
    "w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-violet-500 focus:outline-none focus:ring-4 focus:ring-violet-100";
  return (
    <div className="grid gap-2">
      <label className="text-xs font-semibold text-slate-700">
        Topic taught <span className="text-red-600">*</span>
        <input
          type="text"
          value={value.topicTaught}
          onChange={set("topicTaught")}
          autoFocus={autoFocus}
          placeholder="e.g. Newton's 2nd law – numericals"
          className={`mt-1 ${input}`}
        />
      </label>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs font-semibold text-slate-700">
          Chapter (optional)
          <input type="text" value={value.chapter} onChange={set("chapter")} placeholder="e.g. Laws of Motion" className={`mt-1 ${input}`} />
        </label>
        <label className="text-xs font-semibold text-slate-700">
          Homework / test given (optional)
          <input type="text" value={value.homework} onChange={set("homework")} placeholder="e.g. Exercise 5.2, Q1–10" className={`mt-1 ${input}`} />
        </label>
      </div>
    </div>
  );
}
