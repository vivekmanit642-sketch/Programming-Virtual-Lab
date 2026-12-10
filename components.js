export function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

export function codeEditor({ id, label, value, className = "", placeholder = "", disabled = false }) {
  return `<label class="sr-only" for="${escapeHtml(id)}">${escapeHtml(label)}</label><textarea class="code-editor ${escapeHtml(className)}" id="${escapeHtml(id)}" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="${escapeHtml(label)}"${placeholder ? ` placeholder="${escapeHtml(placeholder)}"` : ""}${disabled ? " disabled" : ""}>${escapeHtml(value)}</textarea>`;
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
