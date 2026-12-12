export interface ParsedLinkMatch {
  href: string;
  label: string;
  nextIndex: number;
}

export function matchLink(
  input: string,
  openBracket: number
): ParsedLinkMatch | null {
  let bracketDepth = 1;
  let closeBracket = -1;
  let pos = openBracket + 1;

  while (pos < input.length) {
    if (input[pos] === "`") {
      const codeEnd = input.indexOf("`", pos + 1);
      if (codeEnd > pos + 1) {
        pos = codeEnd + 1;
        continue;
      }
    }

    if (input[pos] === "[") {
      bracketDepth += 1;
    } else if (input[pos] === "]") {
      bracketDepth -= 1;
      if (bracketDepth === 0) {
        closeBracket = pos;
        break;
      }
    }
    pos += 1;
  }

  if (closeBracket === -1 || input[closeBracket + 1] !== "(") {
    return null;
  }

  let parenDepth = 1;
  let closeParen = -1;
  pos = closeBracket + 2;

  while (pos < input.length) {
    if (input[pos] === "(") {
      parenDepth += 1;
    } else if (input[pos] === ")") {
      parenDepth -= 1;
      if (parenDepth === 0) {
        closeParen = pos;
        break;
      }
    }
    pos += 1;
  }

  if (closeParen === -1) {
    return null;
  }

  const label = input.slice(openBracket + 1, closeBracket);
  const href = input.slice(closeBracket + 2, closeParen).trim();
  if (label.length === 0 || href.length === 0) {
    return null;
  }

  return { href, label, nextIndex: closeParen + 1 };
}
