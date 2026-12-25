"use client";

import { useRef, useState } from "react";

import { reportError } from "@/lib/report-error";

/** Saves one answer; `error` is the text to show when it was refused. */
export type SaveAnswer = (questionId: string, answer: string) => Promise<{ error?: string }>;

/**
 * The answers on screen, each saved on its own as soon as it is given (#1833). One save at a time;
 * of several taps on the same question meanwhile (« + » six times), only the last is sent. A
 * refused answer goes back to the last one saved.
 */
export function useSavedAnswers({
  questions,
  save,
  failed,
}: {
  questions: readonly { id: string; answer: string | null }[];
  save: SaveAnswer;
  /** The text shown when the save could not even be asked (no network). */
  failed: string;
}) {
  const [answers, setAnswers] = useState(() => questions.map((q) => q.answer));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const kept = useRef(questions.map((q) => q.answer));
  const waiting = useRef(new Map<number, string>());
  const busy = useRef(false);

  const show = (index: number, answer: string | null) =>
    setAnswers((all) => all.map((a, i) => (i === index ? answer : a)));

  async function saveWaiting() {
    busy.current = true;
    setSaving(true);
    for (let next = first(waiting.current); next; next = first(waiting.current)) {
      const [index, answer] = next;
      waiting.current.delete(index);
      const refused = await save(questions[index]!.id, answer).catch((cause: unknown) => {
        reportError(cause, "pentathlon-answer");
        return { error: failed };
      });
      if (!refused.error) {
        kept.current[index] = answer;
      } else {
        setError(refused.error);
        if (!waiting.current.has(index)) show(index, kept.current[index]!);
      }
    }
    busy.current = false;
    setSaving(false);
  }

  return {
    answers,
    saving,
    error,
    give(index: number, answer: string) {
      setError(null);
      show(index, answer);
      waiting.current.set(index, answer);
      if (!busy.current) void saveWaiting();
    },
  };
}

const first = <K, V>(map: Map<K, V>): [K, V] | undefined => map.entries().next().value;
