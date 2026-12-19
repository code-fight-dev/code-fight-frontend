import COriginal from "devicons-react/icons/COriginal";
import CplusplusOriginal from "devicons-react/icons/CplusplusOriginal";
import CsharpOriginal from "devicons-react/icons/CsharpOriginal";
import GoOriginalWordmark from "devicons-react/icons/GoOriginalWordmark";
import JavaOriginal from "devicons-react/icons/JavaOriginal";
import JavascriptOriginal from "devicons-react/icons/JavascriptOriginal";
import PythonOriginal from "devicons-react/icons/PythonOriginal";
import RustOriginal from "devicons-react/icons/RustOriginal";
import TypescriptOriginal from "devicons-react/icons/TypescriptOriginal";
import { Database } from "lucide-react";
import { PROGRAMMING_LANGUAGES, type ChallengeLanguage } from "@/entities/challenge";

const icons = {
  c: COriginal,
  cpp: CplusplusOriginal,
  csharp: CsharpOriginal,
  go: GoOriginalWordmark,
  java: JavaOriginal,
  javascript: JavascriptOriginal,
  python: PythonOriginal,
  rust: RustOriginal,
  sql: Database,
  typescript: TypescriptOriginal,
} satisfies Record<ChallengeLanguage | "c", React.ElementType>;

export function PracticeLanguageIcon({ language }: { language: string }) {
  const name = language.trim().toLowerCase();
  const entry = PROGRAMMING_LANGUAGES.find(
    ({ id, label }) => id === name || label.toLowerCase() === name,
  );
  const id = name === "c" ? "c" : entry?.id;
  if (!id) return <span className="text-sm font-medium">{language}</span>;

  const Icon = icons[id];
  const label = entry?.label ?? "C";
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="grid size-10 shrink-0 place-items-center rounded-xl bg-(--app-accent-soft-bg) text-(--app-accent-text)"
    >
      <Icon
        aria-hidden
        size={id === "go" ? 34 : 24}
        className={id === "rust" ? "fill-current" : "rounded-sm"}
      />
    </span>
  );
}
