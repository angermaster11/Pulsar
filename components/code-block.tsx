"use client";

import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from "@tiptap/react";
import { CODE_LANGUAGES, rememberLanguage } from "@/lib/code-languages";

export function CodeBlockView({ node, updateAttributes }: NodeViewProps) {
  const language: string = node.attrs.language ?? "plaintext";
  return (
    <NodeViewWrapper className="code-block">
      <select
        contentEditable={false}
        aria-label="Code language"
        value={language}
        onChange={(event) => {
          rememberLanguage(event.target.value);
          updateAttributes({ language: event.target.value });
        }}
      >
        {/* Pasted code can carry a language that is not in the menu. */}
        {!(language in CODE_LANGUAGES) && <option value={language}>{language}</option>}
        {Object.entries(CODE_LANGUAGES).map(([value, label]) => (
          <option key={value} value={value}>{label}</option>
        ))}
      </select>
      <pre spellCheck={false}><NodeViewContent<"code"> as="code" /></pre>
    </NodeViewWrapper>
  );
}
