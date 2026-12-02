"use client";

import { createContext, useState, type ReactNode } from "react";
import { useViewerSession } from "@/entities/viewer";
import type { ChallengeLanguage } from "@/entities/challenge";

type Draft = {
  language: ChallengeLanguage;
  codeByLanguage: Partial<Record<ChallengeLanguage, string>>;
};

type DraftStoreValue = {
  read: (key: string) => Draft | undefined;
  write: (key: string, draft: Draft) => void;
};

export const ContestDraftContext = createContext<DraftStoreValue | null>(null);

function DraftStore({ children }: { children: ReactNode }) {
  const [drafts] = useState(() => {
    const cache = new Map<string, Draft>();
    return {
      read: (key: string) => cache.get(key),
      write: (key: string, draft: Draft) => {
        cache.set(key, draft);
      },
    };
  });
  return (
    <ContestDraftContext.Provider value={drafts}>{children}</ContestDraftContext.Provider>
  );
}

export function ContestDraftProvider({ children }: { children: ReactNode }) {
  const { viewer } = useViewerSession();
  // Drafts live only in this contest layout's memory and are discarded on account changes.
  return <DraftStore key={viewer?.id ?? "guest"}>{children}</DraftStore>;
}
