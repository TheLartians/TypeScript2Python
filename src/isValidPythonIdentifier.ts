const validNameRegex = /^[a-zA-Z_][\w]*$/;

// Reserved keywords cannot be used as attribute names in the class-based
// TypedDict syntax, so such keys need the functional TypedDict syntax.
const pythonKeywords = new Set([
  "False",
  "None",
  "True",
  "and",
  "as",
  "assert",
  "async",
  "await",
  "break",
  "class",
  "continue",
  "def",
  "del",
  "elif",
  "else",
  "except",
  "finally",
  "for",
  "from",
  "global",
  "if",
  "import",
  "in",
  "is",
  "lambda",
  "nonlocal",
  "not",
  "or",
  "pass",
  "raise",
  "return",
  "try",
  "while",
  "with",
  "yield",
]);

export const isValidPythonIdentifier = (name: string) => {
  return !!name.match(validNameRegex) && !pythonKeywords.has(name);
};
