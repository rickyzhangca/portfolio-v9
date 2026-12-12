export type SimpleMarkdownInline =
  | { type: "text"; value: string }
  | { type: "strong"; children: SimpleMarkdownInline[] }
  | { type: "em"; children: SimpleMarkdownInline[] }
  | { type: "code"; value: string }
  | { type: "link"; href: string; children: SimpleMarkdownInline[] };

export type SimpleMarkdownBlock =
  | { type: "heading"; level: 1 | 2 | 3; children: SimpleMarkdownInline[] }
  | { type: "paragraph"; children: SimpleMarkdownInline[] }
  | { type: "list"; items: SimpleMarkdownInline[][] };
