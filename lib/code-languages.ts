const LAST_LANGUAGE_KEY = "pulsar.code-language";

/** Languages in the code block menu. Values are highlight.js names. */
export const CODE_LANGUAGES: Record<string, string> = {
  plaintext: "Plain text",
  python: "Python",
  java: "Java",
  javascript: "JavaScript",
  typescript: "TypeScript",
  c: "C",
  cpp: "C++",
  csharp: "C#",
  go: "Go",
  rust: "Rust",
  kotlin: "Kotlin",
  swift: "Swift",
  php: "PHP",
  ruby: "Ruby",
  r: "R",
  sql: "SQL",
  bash: "Bash",
  xml: "HTML",
  css: "CSS",
  json: "JSON",
  yaml: "YAML",
  markdown: "Markdown",
};

/** New code blocks start in the language you picked last. */
export const lastLanguage = () => localStorage.getItem(LAST_LANGUAGE_KEY) ?? "python";
export const rememberLanguage = (language: string) =>
  localStorage.setItem(LAST_LANGUAGE_KEY, language);
