# Programming Virtual Lab

An accessible, responsive, data-driven programming lesson template by **Dr. Vivek Tiwari**. The first release contains Practical 001 — Hello, World! — for C, C++, Python, and Java. Each language includes the five learning pages: Game, Theory, Simulation, Debug, and Practice.

This initial release implements 20 interactive learning pages. The remaining 119 practicals per language (476 total) and their pages are intentionally not generated. The chapter selector marks future chapters as unavailable.

## Run locally

The curriculum is loaded as JSON with `fetch`, so serve the project over HTTP rather than opening `index.html` directly.

From the project directory, run one of:

```powershell
py -m http.server 8000
```

```sh
python3 -m http.server 8000
```

Open <http://localhost:8000>. No package install or build step is required.

## Deploy to GitHub Pages

1. Push the project files to a GitHub repository.
2. In **Settings → Pages**, choose the branch and folder containing `index.html` (usually the repository root).
3. Save and open the published Pages URL.

The app uses relative asset and curriculum URLs and requires no API keys or build pipeline.

## Add chapters and practicals

Lesson content lives in [`data/practicals.json`](./data/practicals.json), separate from the page components and interaction logic in [`app.js`](./app.js) and [`components.js`](./components.js).

Each language currently has one practical object. Add another object to that language's `practicals` array with the same shape:

- `id`, `title`, `concept`, and `sourceLines`
- `algorithm`, `blocks`, optional `blockJoiner`, and `hints`
- `errors`, keyed by difficulty level (`2`, `3`, and `4`), with `{ "lineIndex": 0, "replacement": "..." }` entries
- optional `errorBlocks` token arrays for short programs that need meaningful arrangement puzzles at error-correction levels
- `theory`, with one explanation per source line: `meaning`, `concept`, `keywords`, and an illustration kind
- `debugLines`, `debugFeedback`, and `practice`

For Python's short programs, use meaningful token blocks and set `blockJoiner` to `""`; do not add invalid syntax just to lengthen a puzzle. Keep examples and expected text accurate for each language. The current header intentionally exposes only Practical 001; extending navigation to additional curriculum data is a separate step.

The reusable UI helpers are in [`components.js`](./components.js); game/difficulty and mistake logic, progress persistence, line-by-line theory, simulation, debugging, and the practice view are composed in [`app.js`](./app.js). The same-origin compiler client and response validation are isolated in [`compiler-client.js`](./compiler-client.js). Difficulty and mistake-limit settings are stored separately from game progress, selected page, and code drafts in browser `localStorage`.

## Compiler backend interface

No compiler is connected in this release. Practice's **Compile & Run** button is deliberately disabled; sample cases are specifications marked “Not run.” The game and debugging pages perform clearly labeled educational comparisons against their reference source. They do not claim to compile or execute arbitrary student code.

For production execution, configure a **same-origin backend proxy** (for example `POST /api/compile`) and set the `compiler-endpoint` meta tag in `index.html` to `/api/compile`. This enables the practice button; the client sends the source and test specifications to that endpoint and validates its response. Do not put compiler API keys or service credentials in browser JavaScript or GitHub Pages files. Keep provider credentials in backend environment variables, for example `COMPILER_PROVIDER_URL` and `COMPILER_API_TOKEN`.

Suggested request contract:

```json
{
  "language": "python",
  "source": "print('Welcome, Amina!')",
  "stdin": "",
  "tests": [
    { "input": "Amina", "expectedOutput": "Welcome, Amina!" }
  ]
}
```

Suggested response contract:

```json
{
  "status": "completed",
  "compile": { "success": true, "diagnostics": [] },
  "execution": { "success": true, "stdout": "Welcome, Amina!\n", "stderr": "", "exitCode": 0 },
  "tests": [
    { "passed": true, "actualOutput": "Welcome, Amina!\n", "expectedOutput": "Welcome, Amina!" }
  ]
}
```

The backend should validate the language and request sizes, apply rate limits and timeouts, run code in a disposable isolated sandbox with CPU/memory/process limits, disable network access, and return diagnostics as strings and one test result per requested test. Treat source code and compiler output as untrusted. Enable the UI only after the backend is deployed and the returned response is validated; never synthesize success, output, or test results when the service is absent or fails.
