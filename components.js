export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

const LANGUAGE_KEYWORDS = {
  c: new Set(["auto", "break", "case", "char", "const", "continue", "default", "do", "double", "else", "enum", "extern", "float", "for", "goto", "if", "int", "long", "register", "return", "short", "signed", "sizeof", "static", "struct", "switch", "typedef", "union", "unsigned", "void", "volatile", "while"]),
  cpp: new Set(["alignas", "auto", "bool", "break", "case", "catch", "char", "class", "const", "constexpr", "continue", "default", "delete", "do", "double", "else", "enum", "explicit", "extern", "false", "float", "for", "if", "int", "long", "namespace", "new", "nullptr", "private", "protected", "public", "return", "short", "signed", "sizeof", "static", "struct", "switch", "template", "this", "throw", "true", "try", "typedef", "typename", "union", "unsigned", "using", "virtual", "void", "volatile", "while"]),
  python: new Set(["and", "as", "assert", "async", "await", "break", "class", "continue", "def", "del", "elif", "else", "except", "False", "finally", "for", "from", "global", "if", "import", "in", "is", "lambda", "None", "nonlocal", "not", "or", "pass", "raise", "return", "True", "try", "while", "with", "yield"]),
  java: new Set(["abstract", "assert", "boolean", "break", "byte", "case", "catch", "char", "class", "continue", "default", "do", "double", "else", "enum", "extends", "final", "finally", "float", "for", "if", "implements", "import", "instanceof", "int", "interface", "long", "native", "new", "package", "private", "protected", "public", "return", "short", "static", "strictfp", "super", "switch", "synchronized", "this", "throw", "throws", "transient", "try", "void", "volatile", "while"])
};

function highlightCode(source, language) {
  const keywords = LANGUAGE_KEYWORDS[language] || LANGUAGE_KEYWORDS.c;
  const tokenPattern = /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\*[\s\S]*?\*\/|\/\/[^\n]*|#[^\n]*|\b\d+(?:\.\d+)?\b|\b[A-Za-z_]\w*\b/g;
  return String(source).replace(tokenPattern, (token) => {
    let tokenClass = "";
    if (/^["']/.test(token)) tokenClass = "syntax-string";
    else if (/^\/\*|^\/\//.test(token) || (language === "python" && /^#/.test(token))) tokenClass = "syntax-comment";
    else if (/^#/.test(token)) tokenClass = "syntax-directive";
    else if (/^\d/.test(token)) tokenClass = "syntax-number";
    else if (keywords.has(token)) tokenClass = "syntax-keyword";
    return tokenClass
      ? `<span class="${tokenClass}">${escapeHtml(token)}</span>`
      : escapeHtml(token);
  });
}

export function codeEditor({ id, label, value, className = "", placeholder = "", disabled = false, language = "c" }) {
  const lines = String(value).split(/\r\n?|\n/).length;
  const gutter = Array.from({ length: lines }, (_, index) => `<span>${index + 1}</span>`).join("");
  return `<label class="sr-only" for="${escapeHtml(id)}">${escapeHtml(label)}</label><div class="code-editor-frame"><pre class="code-highlight" aria-hidden="true"><code>${highlightCode(value, language) || " "}</code></pre><div class="code-gutter" aria-hidden="true">${gutter}</div><textarea class="code-editor ${escapeHtml(className)}" id="${escapeHtml(id)}" data-language="${escapeHtml(language)}" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="${escapeHtml(label)}"${placeholder ? ` placeholder="${escapeHtml(placeholder)}"` : ""}${disabled ? " disabled" : ""}>${escapeHtml(value)}</textarea></div>`;
}

export function enhanceCodeEditor(editor) {
  const frame = editor.closest(".code-editor-frame");
  const highlightedCode = frame.querySelector(".code-highlight code");
  const gutter = frame.querySelector(".code-gutter");
  const render = () => {
    highlightedCode.innerHTML = highlightCode(editor.value, editor.dataset.language) || " ";
    gutter.innerHTML = Array.from(
      { length: editor.value.split(/\r\n?|\n/).length },
      (_, index) => `<span>${index + 1}</span>`
    ).join("");
    highlightedCode.style.transform = `translate(${-editor.scrollLeft}px, ${-editor.scrollTop}px)`;
    gutter.style.transform = `translateY(${-editor.scrollTop}px)`;
  };
  editor.addEventListener("input", render);
  editor.addEventListener("scroll", render, { passive: true });
  render();
}

export function feedbackMessage(message, type = "") {
  return `<div class="feedback-message ${escapeHtml(type)}" role="status">${escapeHtml(message)}</div>`;
}

export function consolePanel({ title, output, empty = false, status = "Not compiled" }) {
  return `<div class="console-panel">
    <div class="console-heading"><span>${escapeHtml(title)}</span><span class="backend-inline">${escapeHtml(status)}</span></div>
    <pre class="console-output${empty ? " is-empty" : ""}">${escapeHtml(output)}</pre>
  </div>`;
}

export function sampleTestCase({ index, input, output }) {
  return `<div class="test-result"><strong>Sample ${index} · Not run</strong>Input: ${escapeHtml(input)}<br>Expected output: ${escapeHtml(output)}</div>`;
}

export function testCaseResult({ index, passed, actualOutput, expectedOutput }) {
  return `<div class="test-result${passed ? " test-passed" : " test-failed"}"><strong>Sample ${index} · ${passed ? "Passed" : "Failed"}</strong>Actual output: ${escapeHtml(actualOutput || "(no output)")}<br>Expected output: ${escapeHtml(expectedOutput)}</div>`;
}
