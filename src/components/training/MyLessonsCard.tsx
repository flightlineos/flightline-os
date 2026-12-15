import { NotebookPen } from "lucide-react";
import type { Debrief } from "@/lib/training/debrief";
import LessonNotes from "./LessonNotes";

/** Student home: notes from their latest lesson, earlier ones folded away. */
export default function MyLessonsCard({ lessons }: { lessons: Debrief[] }) {
  if (lessons.length === 0) return null;
  const [latest, ...earlier] = lessons;
  return (
    <section id="last-lesson" aria-labelledby="last-lesson-h" className="scroll-mt-4 rounded-2xl border border-line bg-panel p-4">
      <h2 id="last-lesson-h" className="flex items-center gap-2 text-base font-bold text-ink"><NotebookPen className="h-5 w-5 text-sky-300" aria-hidden /> From your last lesson</h2>
      <LessonNotes d={latest} className="mt-2" />
      {earlier.length > 0 && (
        <details className="mt-2">
          <summary className="min-h-[40px] cursor-pointer py-2 text-sm font-semibold text-ink-2">Earlier lessons ({earlier.length})</summary>
          <div className="space-y-2">{earlier.map((d) => <LessonNotes key={d.id} d={d} />)}</div>
        </details>
      )}
    </section>
  );
}
