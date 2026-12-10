function compilerEndpoint() {
  const configured = document.querySelector('meta[name="compiler-endpoint"]')?.content.trim();
  if (!configured) return null;
  let endpoint;
  try {
    endpoint = new URL(configured, window.location.origin);
  } catch (error) {
    throw new Error("The compiler endpoint configuration is not a valid URL.", { cause: error });
  }
  if (endpoint.origin !== window.location.origin) {
    throw new Error("The compiler endpoint must be same-origin; place provider credentials on the backend.");
  }
  return endpoint.href;
}

export function hasCompilerBackend() {
  return compilerEndpoint() !== null;
}

function isStringArray(value) {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

export async function compileAndRun(request) {
  const endpoint = compilerEndpoint();
  if (!endpoint) throw new Error("No compiler backend is configured.");

  const response = await fetch(endpoint, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request)
  });
  if (!response.ok) throw new Error(`Compiler service returned HTTP ${response.status}.`);

  let result;
  try {
    result = await response.json();
  } catch (error) {
    throw new Error("Compiler service returned invalid JSON.", { cause: error });
  }
  if (
    !result ||
    result.status !== "completed" ||
    typeof result.compile?.success !== "boolean" ||
    !isStringArray(result.compile.diagnostics) ||
    typeof result.execution?.success !== "boolean" ||
    typeof result.execution.stdout !== "string" ||
    typeof result.execution.stderr !== "string" ||
    !Number.isInteger(result.execution.exitCode) ||
    !Array.isArray(result.tests) ||
    result.tests.length !== request.tests.length
  ) {
    throw new Error("Compiler service returned an incomplete or unsupported result.");
  }
  const validTests = result.tests.every((test, index) =>
    typeof test?.passed === "boolean" &&
    typeof test.actualOutput === "string" &&
    test.expectedOutput === request.tests[index].expectedOutput
  );
  if (!validTests) throw new Error("Compiler service returned invalid test results.");
  return result;
}
