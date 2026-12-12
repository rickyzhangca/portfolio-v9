const WHITESPACE_CHAR_REGEX = /\s/u;
const SAFE_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

export function isSafeHref(rawHref: string): boolean {
  const href = rawHref.trim();
  if (href.length === 0) {
    return false;
  }

  if (href.startsWith("/")) {
    return !(href.startsWith("//") || href.startsWith("/\\"));
  }

  try {
    const parsed = new URL(href);
    return SAFE_PROTOCOLS.has(parsed.protocol);
  } catch {
    return false;
  }
}

export function findClosingBold(input: string, from: number): number {
  if (from >= input.length || WHITESPACE_CHAR_REGEX.test(input[from])) {
    return -1;
  }

  let pos = from;
  while (pos < input.length - 1) {
    if (input[pos] === "`") {
      const codeEnd = input.indexOf("`", pos + 1);
      if (codeEnd > pos + 1) {
        pos = codeEnd + 1;
        continue;
      }
    }

    if (input[pos] === "*" && input[pos + 1] === "*") {
      // Shift to the last two stars in a longer run so `***text***` and
      // `**bold *italic***` pair their inner `*` with the nested emphasis.
      while (input[pos + 2] === "*") {
        pos += 1;
      }
      if (pos > from && !WHITESPACE_CHAR_REGEX.test(input[pos - 1])) {
        return pos;
      }
    }

    pos += 1;
  }

  return -1;
}

export function findClosingItalic(input: string, from: number): number {
  if (from >= input.length || WHITESPACE_CHAR_REGEX.test(input[from])) {
    return -1;
  }

  let pos = from;
  while (pos < input.length) {
    if (input[pos] === "`") {
      const codeEnd = input.indexOf("`", pos + 1);
      if (codeEnd > pos + 1) {
        pos = codeEnd + 1;
        continue;
      }
    }

    if (input[pos] === "*" && input[pos + 1] === "*") {
      pos += 2;
      continue;
    }

    if (
      input[pos] === "*" &&
      pos > from &&
      !WHITESPACE_CHAR_REGEX.test(input[pos - 1])
    ) {
      return pos;
    }

    pos += 1;
  }

  return -1;
}
