import { RATING_LABELS, vagueTopic } from "../../utils/vishistDiary";

const norm = (t) => String(t || "").toLowerCase().replace(/[\s\p{P}\p{S}]/gu, "");
const plainSame = (value, subject) =>
  norm(value?.topicTaught) === norm(value?.chapter) ? "chapter" : subject ? "subject" : "chapter";

/**
 * "What was taught" for a SATHEE VISHIST session: topic (required), chapter
 * and homework / test given (optional), and quick feedback: "Did the
 * students understand?" 1-5 with a comment (optional).
 * value = { topicTaught, chapter, homework, rating, feedback }.
 */
export default function DiaryFields({ value, onChange, autoFocus = false, subject = "" }) {
  const vague = vagueTopic(value, subject);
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
          className={`mt-1 ${input} ${vague ? "border-amber-500 ring-2 ring-amber-200" : ""}`}
        />
        {vague ? (
          <span className="mt-1 block text-xs font-medium text-amber-800">
            This is just the {plainSame(value, subject)} name. Write what exactly was taught, e.g. &quot;Sound – echo and speed of sound, numericals 1–10&quot;.
          </span>
        ) : null}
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
      <div>
        <p className="text-xs font-semibold text-slate-700">Did the students understand? (optional)</p>
        <div className="mt-1 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Did the students understand?">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={value.rating === n}
              aria-label={`${n} – ${RATING_LABELS[n]}`}
              onClick={() => onChange({ ...value, rating: value.rating === n ? null : n })}
              className={`flex min-w-[3.5rem] flex-col items-center rounded-lg border px-2 py-1 text-xs ${
                value.rating === n
                  ? n <= 2
                    ? "border-red-400 bg-red-50 text-red-800"
                    : n === 3
                      ? "border-amber-400 bg-amber-50 text-amber-900"
                      : "border-emerald-400 bg-emerald-50 text-emerald-800"
                  : "border-slate-300 bg-white text-slate-600"
              }`}
            >
              <span className="text-base font-bold">{n}</span>
              <span>{RATING_LABELS[n]}</span>
            </button>
          ))}
        </div>
        <input
          type="text"
          value={value.feedback || ""}
          onChange={set("feedback")}
          placeholder="Comment (optional), e.g. students asked for more numericals"
          className={`mt-2 ${input}`}
        />
      </div>
    </div>
  );
}
