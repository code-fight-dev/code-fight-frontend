"use client";

import dynamic from "next/dynamic";
import { useMonaco } from "@monaco-editor/react";
import { useEffect } from "react";
import type { editor } from "monaco-editor";
import { defineCodeFightMonacoThemes } from "@/features/preferences/model/editorMonaco";
import { MonacoLoadingView } from "./MonacoLoadingView";
import type { EditorChange } from "@/features/match-replay/model/capture/recorder";

const MonacoEditor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => <MonacoLoadingView />,
});

type Props = {
  language: string;
  value: string;
  editorTheme: string;
  editorOptions: editor.IStandaloneEditorConstructionOptions;
  onChange: (value: string, changes?: readonly EditorChange[]) => void;
};

export function ConfiguredMonacoEditor({
  language,
  value,
  editorTheme,
  editorOptions,
  onChange,
}: Props) {
  const monacoInstance = useMonaco();

  useEffect(() => {
    if (!monacoInstance) {
      return;
    }

    monacoInstance.editor.setTheme(editorTheme);
  }, [editorTheme, monacoInstance]);

  return (
    <MonacoEditor
      height="100%"
      language={language}
      theme={editorTheme}
      value={value}
      beforeMount={defineCodeFightMonacoThemes}
      onChange={(nextValue, event) =>
        onChange(
          nextValue ?? "",
          event.isUndoing || event.isRedoing
            ? event.changes.map((change) => ({
                ...change,
                operation: event.isUndoing ? ("undo" as const) : ("redo" as const),
              }))
            : event.changes,
        )
      }
      options={editorOptions}
    />
  );
}
