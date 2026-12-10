import { codeEditor, consolePanel, enhanceCodeEditor, escapeHtml, feedbackMessage, sampleTestCase, testCaseResult } from "./components.js";
import { compileAndRun, hasCompilerBackend } from "./compiler-client.js";

const STORAGE_KEY = "programming-virtual-lab:v1";
const LANGUAGE_KEYS = ["c", "cpp", "python", "java"];
const PAGES = ["game", "theory", "simulation", "debug", "practice"];
const MISTAKE_LIMITS = ["unlimited", 10, 5, 3, 2, 1, 0];
const LEVELS = [
  { number: 1, name: "Beginner", mode: "Arrange correct code" },
  { number: 2, name: "Easy", mode: "Arrange and fix one error" },
  { number: 3, name: "Medium", mode: "Arrange and fix multiple errors" },
  { number: 4, name: "Hard", mode: "Arrange code fragments and debug" },
  { number: 5, name: "Expert", mode: "Independent coding" }
];

const elements = {
  chapter: document.querySelector("#chapter-select"),
  practical: document.querySelector("#practical-select"),
  title: document.querySelector("#lesson-title"),
  concept: document.querySelector("#lesson-concept"),
  progressTrack: document.querySelector(".progress-track"),
  progressFill: document.querySelector(".progress-fill"),
  progressValue: document.querySelector("#progress-value"),
  announcement: document.querySelector("#live-announcement"),
  fullscreen: document.querySelector("#fullscreen-button"),
  lab: document.querySelector("#lab")
};

let curriculum;
let intervalId = null;
let state = loadState();

function defaultState() {
  return {
    language: "c",
    page: "game",
    chapter: "1",
    practical: "001",
    gameSettings: {},
    games: {},
    drafts: {},
    theoryIndex: {},
    theorySeen: {},
    simulationStep: {},
    simulationSpeed: {},
    debugAttempts: {},
    debugComplete: {},
    practiceResults: {},
    practiceBusy: {},
    practiceComplete: {},
    completedLevels: {}
  };
}

function loadState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return defaultState();
    const parsed = JSON.parse(saved);
    const restored = { ...defaultState(), ...parsed };
    restored.gameSettings = parsed.gameSettings && typeof parsed.gameSettings === "object"
      ? { ...parsed.gameSettings }
      : {};
    LANGUAGE_KEYS.forEach((language) => {
      const key = `${language}:001`;
      const settings = restored.gameSettings[key] || {};
      const oldGame = restored.games[key];
      const savedLevel = settings.level ?? oldGame?.level ?? 1;
      const savedLimit = settings.mistakeLimit;
      restored.gameSettings[key] = {
        level: Number.isInteger(savedLevel) && savedLevel >= 1 && savedLevel <= LEVELS.length ? savedLevel : 1,
        mistakeLimit: MISTAKE_LIMITS.includes(savedLimit) ? savedLimit : 5
      };
      if (oldGame) delete oldGame.level;
    });
    return restored;
  } catch (error) {
    console.error("Could not load saved lab progress.", error);
    return defaultState();
  }
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (error) {
    console.error("Could not save lab progress.", error);
    announce("Progress could not be saved in this browser.");
  }
}

function announce(message) {
  elements.announcement.textContent = message;
}

function keyForLanguage(suffix = "") {
  return `${state.language}:001${suffix ? `:${suffix}` : ""}`;
}

function languageData() {
  return curriculum.languages[state.language];
}

function practicalData() {
  return languageData().practicals[0];
}

function getGameSettings() {
  const key = keyForLanguage();
  if (!state.gameSettings[key]) state.gameSettings[key] = { level: 1, mistakeLimit: 5 };
  const settings = state.gameSettings[key];
  if (!Number.isInteger(settings.level) || settings.level < 1 || settings.level > LEVELS.length) settings.level = 1;
  if (!MISTAKE_LIMITS.includes(settings.mistakeLimit)) settings.mistakeLimit = 5;
  return settings;
}

function getMistakesRemaining(mistakes, limit = getGameSettings().mistakeLimit) {
  return limit === "unlimited" ? "Unlimited" : String(Math.max(0, limit - mistakes));
}

function pageProgress() {
  const data = practicalData();
  const gameDone = Boolean((state.completedLevels[keyForLanguage()] || []).length);
  const theoryDone = (state.theorySeen[keyForLanguage()] || []).length >= data.theory.length;
  const simulationDone = Boolean(state.simulationStep[keyForLanguage()] === SIMULATION_STAGES.length);
  const debugDone = Boolean(state.debugComplete[keyForLanguage()]);
  const practiceDone = Boolean(state.practiceComplete[keyForLanguage()]);
  return [gameDone, theoryDone, simulationDone, debugDone, practiceDone].filter(Boolean).length * 20;
}

function updateProgress() {
  const percentage = pageProgress();
  elements.progressFill.style.width = `${percentage}%`;
  elements.progressTrack.setAttribute("aria-valuenow", String(percentage));
  elements.progressValue.textContent = `${percentage}%`;
}

function updateHeader() {
  const practical = practicalData();
  elements.chapter.value = state.chapter;
  elements.practical.value = state.practical;
  document.querySelectorAll(".language-button[data-language]").forEach((button) => {
    const active = button.dataset.language === state.language;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  elements.title.textContent = practical.title;
  elements.concept.textContent = practical.concept;
}

function setPage(page, focus = false) {
  if (!PAGES.includes(page)) return;
  if (state.page !== page) {
    clearInterval(intervalId);
    intervalId = null;
  }
  state.page = page;
  document.querySelectorAll(".tab-button").forEach((button) => {
    const active = button.dataset.page === page;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-selected", String(active));
    button.tabIndex = active ? 0 : -1;
  });
  PAGES.forEach((name) => {
    document.querySelector(`#page-${name}`).hidden = name !== page;
  });
  saveState();
  if (focus) document.querySelector(`[data-page="${page}"]`).focus();
}

function render() {
  updateHeader();
  renderGame();
  renderTheory();
  renderSimulation();
  renderDebug();
  renderPractice();
  setPage(state.page);
  updateProgress();
}

function getGame() {
  const key = keyForLanguage();
  const settings = getGameSettings();
  if (!state.games[key]) {
    state.games[key] = { mistakes: 0, placed: [], blockOrder: [], arranged: false, code: "", undoCode: "", complete: false, failed: false };
  }
  const expectedBlockCount = gameBlocks(settings.level).length;
  if (!Array.isArray(state.games[key].blockOrder) || state.games[key].blockOrder.length !== expectedBlockCount) {
    state.games[key].blockOrder = shuffledBlockOrder(expectedBlockCount);
    state.games[key].placed = [];
    if (settings.level >= 2 && settings.level <= 4) {
      state.games[key].arranged = false;
      state.games[key].code = "";
    }
  }
  return state.games[key];
}

function shuffledBlockOrder(length) {
  const order = Array.from({ length }, (_, index) => index);
  for (let index = order.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [order[index], order[swapIndex]] = [order[swapIndex], order[index]];
  }
  if (order.length > 1 && order.every((value, index) => value === index)) {
    [order[0], order[1]] = [order[1], order[0]];
  }
  return order;
}

function gameStartCode(level) {
  const practical = practicalData();
  if (level === 5) return "";
  const lines = [...practical.sourceLines];
  if (level > 1) {
    (practical.errors[String(level)] || []).forEach((error) => {
      lines[error.lineIndex] = error.replacement;
    });
  }
  return lines.join("\n");
}

function gameBlocks(level) {
  const practical = practicalData();
  if (level === 1) return practical.blocks;
  if (level >= 2 && level <= 4) {
    if (practical.errorBlocks?.[String(level)]) return practical.errorBlocks[String(level)];
    return gameStartCode(level).split("\n");
  }
  return practical.blocks;
}

function joinGameBlocks(level, blocks) {
  const practical = practicalData();
  const tokenBlocks = level === 1 || practical.errorBlocks?.[String(level)];
  return blocks.join(tokenBlocks ? practical.blockJoiner ?? "\n" : "\n");
}

function codeMatches(source, expected) {
  const normalize = (code) => code.replace(/\r\n?/g, "\n").split("\n").map((line) => line.trimEnd()).join("\n").trimEnd();
  return normalize(source) === normalize(expected);
}

function gameStatus(game, level) {
  if (game.complete) return feedbackMessage("Challenge complete. Your solution matches the expected program.", "success");
  if (game.failed) return feedbackMessage("Challenge failed: the mistake limit was exceeded. Reset this level to try again.", "error");
  if (game.feedback) return feedbackMessage(game.feedback, game.feedbackType || "");
  return "";
}

function getCodeProgress(source, expected) {
  const sourceLines = source.replace(/\r\n?/g, "\n").split("\n");
  const expectedLines = expected.split("\n");
  const matchingLines = expectedLines.filter((line, index) => sourceLines[index]?.trimEnd() === line.trimEnd()).length;
  return Math.round((matchingLines / expectedLines.length) * 100);
}

function renderGame() {
  const practical = practicalData();
  const game = getGame();
  const settings = getGameSettings();
  const levelNumber = settings.level;
  const level = LEVELS[levelNumber - 1];
  const mistakeLimit = settings.mistakeLimit;
  const mistakeLimitLabel = mistakeLimit === "unlimited" ? "Unlimited" : String(mistakeLimit);
  const isArrangementLevel = levelNumber >= 2 && levelNumber <= 4;
  const isArrange = levelNumber === 1 || (isArrangementLevel && !game.arranged);
  const isExpert = levelNumber === 5;
  const showHints = levelNumber < 4;
  const currentBlocks = gameBlocks(levelNumber);
  const levelOptions = LEVELS.map((item) => `<option value="${item.number}"${item.number === levelNumber ? " selected" : ""}>Level ${item.number} - ${item.name}: ${escapeHtml(item.mode)}.</option>`).join("");
  const limitOptions = MISTAKE_LIMITS.map((limit) => {
    const value = limit === "unlimited" ? "unlimited" : String(limit);
    const label = limit === "unlimited" ? "Unlimited" : String(limit);
    return `<option value="${value}"${limit === mistakeLimit ? " selected" : ""}>${label}</option>`;
  }).join("");
  const blocks = game.blockOrder.map((index) => {
    const block = currentBlocks[index];
    const used = game.placed.includes(index);
    return `<button class="code-block${used ? " is-used" : ""}" type="button" draggable="true" data-block-id="${index}" aria-label="Code block ${index + 1}: ${escapeHtml(block)}">${escapeHtml(block)}</button>`;
  }).join("");
  const placed = game.placed.map((blockIndex, index) => `<div class="placed-block"><span class="line-number">${index + 1}</span><code>${escapeHtml(currentBlocks[blockIndex])}</code></div>`).join("");
  const workspace = isArrange
    ? `<div class="code-workspace" id="code-workspace" aria-label="Student code workspace" aria-dropeffect="move">${placed || `<span class="workspace-placeholder">Click a code block or drag it here</span>`}</div>`
    : codeEditor({ id: "game-editor", label: `Editable ${languageData().name} source code`, value: game.code, disabled: game.complete || game.failed, language: state.language });
  const errorCount = (practical.errors[String(levelNumber)] || []).reduce((total, error) => total + (error.count || 1), 0);
  const bank = isArrange
    ? `<div class="code-bank" id="code-bank" aria-label="Shuffled code bank">${blocks}</div>`
    : `<div class="code-bank code-bank-note"><p class="block-instruction">${isExpert ? "Write the complete program from memory." : "Repair the program by editing its source."}</p><p class="level-note">${isExpert ? "No code bank or hints at this level." : `${errorCount} injected error${errorCount === 1 ? "" : "s"} to correct.`}</p></div>`;
  const progressText = isArrange
    ? `${game.placed.length}/${currentBlocks.length}`
    : `${getCodeProgress(game.code, practical.sourceLines.join("\n"))}%`;
  const progressPercent = isArrange
    ? Math.round((game.placed.length / currentBlocks.length) * 100)
    : getCodeProgress(game.code, practical.sourceLines.join("\n"));
  const gameCompleted = game.complete;
  const status = gameStatus(game, level);
  const remaining = getMistakesRemaining(game.mistakes, mistakeLimit);
  document.querySelector("#game-content").innerHTML = `
    <div class="problem-banner game-prompt">
      <span class="problem-icon" aria-hidden="true">?</span>
      <div><strong>Challenge ${String(levelNumber).padStart(2, "0")} of 05</strong><p>Write a ${escapeHtml(languageData().name)} program that prints this lesson's title in the console.</p></div>
    </div>
    <div class="game-toolbar" role="group" aria-label="Difficulty and mistake settings">
      <label class="toolbar-field" for="game-level-select"><span>Difficulty Level</span><select id="game-level-select" class="toolbar-select">${levelOptions}</select></label>
      <label class="toolbar-field" for="mistake-limit-select"><span>Mistakes Allowed</span><select id="mistake-limit-select" class="toolbar-select">${limitOptions}</select></label>
      <div class="mistake-dashboard" aria-label="Challenge status">
        <div class="mini-metric metric-progress"><span class="metric-label">Code Progress</span><span class="metric-value" data-code-progress>${progressText}</span><span class="metric-track" role="progressbar" aria-label="Code progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progressPercent}"><span class="metric-fill" style="width:${progressPercent}%"></span></span></div>
        <div class="mini-metric"><span class="metric-label">Mistakes Used</span><span class="metric-value" data-mistakes-used>${game.mistakes}</span></div>
        <div class="mini-metric"><span class="metric-label">Mistakes Remaining</span><span class="metric-value" data-mistakes-remaining>${remaining}</span></div>
      </div>
    </div>
    <div class="game-grid">
      <section class="work-panel algorithm-panel" aria-labelledby="algorithm-heading">
        <div class="panel-heading"><h3 id="algorithm-heading">Algorithm</h3><span class="subtle-label">Plan</span></div>
        <div class="panel-body"><ol class="algorithm-list">${practical.algorithm.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol></div>
      </section>
      <section class="work-panel" aria-labelledby="bank-heading">
        <div class="panel-heading"><h3 id="bank-heading">${isArrange ? "Shuffled code bank" : "Challenge brief"}</h3><span class="subtle-label">${isArrange ? "Drag or click" : `Level ${levelNumber}`}</span></div>
        <div class="panel-body">${bank}</div>
      </section>
      <section class="work-panel" aria-labelledby="workspace-heading">
        <div class="panel-heading"><h3 id="workspace-heading">Student workspace</h3><span class="subtle-label">${escapeHtml(languageData().fileName)}</span></div>
        <div class="panel-body">
          ${workspace}
          <div class="editor-meta"><span>${isArrange ? "Place blocks in program order" : "Edits and drafts are saved automatically"}</span><span data-editor-mistakes>${game.mistakes}/${mistakeLimitLabel} mistakes</span></div>
        </div>
      </section>
    </div>
    <div class="game-lower">
      <div class="game-control-area">
        <div class="game-actions">
          <button class="button button-sm" type="button" data-action="reset-game"><span class="button-icon" aria-hidden="true">↻</span>Reset</button>
          <button class="button button-sm" type="button" data-action="undo" ${gameCompleted || game.failed || (isArrange ? !game.placed.length : !game.undoCode) ? "disabled" : ""}><span class="button-icon" aria-hidden="true">↶</span>Undo</button>
          ${showHints ? `<button class="button button-sm button-quiet" type="button" data-action="hint" ${gameCompleted || game.failed ? "disabled" : ""}>Hint</button>` : ""}
          <button class="button button-primary button-sm" type="button" data-action="run-game" ${gameCompleted || game.failed ? "disabled" : ""}><span class="button-icon" aria-hidden="true">▶</span>${isArrange ? levelNumber === 1 ? "Check code" : "Check arrangement" : "Run Code"}</button>
          ${gameCompleted ? `<button class="button button-sm next-level" type="button" data-action="next-level" ${levelNumber === LEVELS.length ? "disabled" : ""}>${levelNumber === 5 ? "All levels complete" : "Next level"} <span aria-hidden="true">→</span></button>` : ""}
        </div>
        <div id="game-hint" class="hint-message" ${game.hint ? "" : "hidden"}>${escapeHtml(game.hint || "")}</div>
        <div id="game-feedback">${status}</div>
      </div>
      <div class="game-output">${consolePanel({ title: "Expected output preview", status: "Educational check · not compiled", output: game.complete ? "Hello, World!" : "Complete the source check to preview expected output.", empty: !game.complete })}</div>
    </div>`;
  const content = document.querySelector("#game-content");
  content.onclick = handleGameClick;
  content.querySelector("#game-level-select").addEventListener("change", (event) => {
    startLevel(Number(event.target.value));
  });
  content.querySelector("#mistake-limit-select").addEventListener("change", (event) => {
    settings.mistakeLimit = event.target.value === "unlimited" ? "unlimited" : Number(event.target.value);
    const currentGame = getGame();
    if (!currentGame.complete) {
      if (settings.mistakeLimit !== "unlimited" && currentGame.mistakes > settings.mistakeLimit) {
        currentGame.failed = true;
        currentGame.feedback = `Mistakes used (${currentGame.mistakes}) exceed the new ${settings.mistakeLimit}-mistake limit. Increase the allowance or reset this level to continue.`;
        currentGame.feedbackType = "error";
      } else if (currentGame.failed) {
        currentGame.failed = false;
        currentGame.feedback = "";
        currentGame.feedbackType = "";
      }
    }
    saveState();
    renderGame();
  });
  content.ondragstart = handleDragStart;
  const workspaceElement = content.querySelector("#code-workspace");
  if (workspaceElement) {
    workspaceElement.ondragover = (event) => event.preventDefault();
    workspaceElement.ondrop = handleDrop;
  }
  const editor = content.querySelector("#game-editor");
  if (editor) {
    enhanceCodeEditor(editor);
    editor.addEventListener("input", handleGameEditorInput);
  }
}

function startLevel(levelNumber) {
  if (!Number.isInteger(levelNumber) || levelNumber < 1 || levelNumber > 5) return;
  const settings = getGameSettings();
  settings.level = levelNumber;
  const game = getGame();
  game.mistakes = 0;
  game.placed = [];
  game.blockOrder = shuffledBlockOrder(gameBlocks(levelNumber).length);
  game.arranged = false;
  game.code = levelNumber >= 2 && levelNumber <= 4 ? "" : gameStartCode(levelNumber);
  game.undoCode = "";
  game.complete = false;
  game.failed = false;
  game.feedback = "";
  game.feedbackType = "";
  game.hint = "";
  saveState();
  renderGame();
}

function addMistake(game) {
  game.mistakes += 1;
  const limit = getGameSettings().mistakeLimit;
  if (limit !== "unlimited" && game.mistakes > limit) {
    game.failed = true;
    game.feedback = `The ${limit}-mistake limit has been exceeded. Reset the level to try again.`;
    game.feedbackType = "error";
  } else {
    game.feedback = "That attempt is not correct yet. Review your code and try again.";
    game.feedbackType = "error";
  }
  saveState();
  renderGame();
}

function completeGame(game) {
  game.complete = true;
  game.feedback = "Correct. The program matches the expected solution for this challenge.";
  game.feedbackType = "success";
  const key = keyForLanguage();
  const levelNumber = getGameSettings().level;
  state.completedLevels[key] = [...new Set([...(state.completedLevels[key] || []), levelNumber])];
  saveState();
  renderGame();
  updateProgress();
  announce(`Level ${levelNumber} complete.`);
}

function placeBlock(index) {
  const game = getGame();
  const practical = practicalData();
  const levelNumber = getGameSettings().level;
  const isArrangementLevel = levelNumber >= 2 && levelNumber <= 4 && !game.arranged;
  if ((levelNumber !== 1 && !isArrangementLevel) || game.complete || game.failed || game.placed.includes(index)) return;
  const currentBlocks = gameBlocks(levelNumber);
  const expectedIndex = game.placed.length;
  game.placed.push(index);
  if (index !== expectedIndex) {
    addMistake(game);
    if (game.failed) return;
    const updated = getGame();
    updated.placed = game.placed;
  }
  const assembled = joinGameBlocks(levelNumber, game.placed.map((blockIndex) => currentBlocks[blockIndex]));
  if (game.placed.length === currentBlocks.length) {
    if (levelNumber === 1 && codeMatches(assembled, practical.sourceLines.join("\n"))) {
      completeGame(game);
      return;
    }
    if (isArrangementLevel && codeMatches(assembled, gameStartCode(levelNumber))) {
      game.arranged = true;
      game.code = assembled;
    }
  }
  saveState();
  renderGame();
}

function handleDragStart(event) {
  const block = event.target.closest("[data-block-id]");
  if (!block) return;
  event.dataTransfer.setData("text/plain", block.dataset.blockId);
  event.dataTransfer.effectAllowed = "move";
}

function handleDrop(event) {
  event.preventDefault();
  const index = Number(event.dataTransfer.getData("text/plain"));
  if (Number.isInteger(index)) placeBlock(index);
}

function handleGameEditorInput(event) {
  const game = getGame();
  game.undoCode = game.code;
  game.code = event.target.value;
  game.feedback = "";
  game.hint = "";
  const progress = document.querySelector("#game-content .mistake-dashboard .mini-metric .metric-value");
  const percentage = getCodeProgress(game.code, practicalData().sourceLines.join("\n"));
  if (progress) progress.textContent = `${percentage}%`;
  const progressBar = document.querySelector("#game-content .metric-progress .metric-track");
  if (progressBar) {
    progressBar.setAttribute("aria-valuenow", String(percentage));
    progressBar.querySelector(".metric-fill").style.width = `${percentage}%`;
  }
  const undoButton = document.querySelector('#game-content [data-action="undo"]');
  if (undoButton) undoButton.disabled = false;
  document.querySelector("#game-feedback").replaceChildren();
  document.querySelector("#game-hint").hidden = true;
  saveState();
}

function handleGameClick(event) {
  const block = event.target.closest("[data-block-id]");
  if (block) {
    placeBlock(Number(block.dataset.blockId));
    return;
  }
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const game = getGame();
  const levelNumber = getGameSettings().level;
  const action = button.dataset.action;
  if (action === "reset-game") startLevel(levelNumber);
  if (action === "undo") {
    if (levelNumber === 1 || (levelNumber >= 2 && levelNumber <= 4 && !game.arranged)) game.placed.pop();
    else if (game.undoCode) {
      const current = game.code;
      game.code = game.undoCode;
      game.undoCode = current;
    }
    game.feedback = "";
    game.hint = "";
    saveState();
    renderGame();
  }
  if (action === "hint") {
    const hints = practicalData().hints;
    const hintIndex = levelNumber === 1 ? game.placed.length : levelNumber - 2;
    game.hint = hints[Math.min(Math.max(0, hintIndex), hints.length - 1)];
    saveState();
    renderGame();
  }
  if (action === "run-game") {
    if (levelNumber >= 2 && levelNumber <= 4 && !game.arranged) {
      const currentBlocks = gameBlocks(levelNumber);
      const source = joinGameBlocks(levelNumber, game.placed.map((index) => currentBlocks[index]));
      if (game.placed.length === currentBlocks.length && codeMatches(source, gameStartCode(levelNumber))) {
        game.arranged = true;
        game.code = source;
        saveState();
        renderGame();
      } else {
        addMistake(game);
      }
      return;
    }
    const source = levelNumber === 1
      ? joinGameBlocks(levelNumber, game.placed.map((index) => practicalData().blocks[index]))
      : game.code;
    if (codeMatches(source, practicalData().sourceLines.join("\n"))) completeGame(game);
    else addMistake(game);
  }
  if (action === "next-level" && levelNumber < 5 && game.complete) startLevel(levelNumber + 1);
}

function theoryIndex() {
  const key = keyForLanguage();
  const count = practicalData().theory.length;
  return Math.min(Number(state.theoryIndex[key] || 0), count - 1);
}

function selectTheoryLine(index) {
  const key = keyForLanguage();
  const selected = Math.max(0, Math.min(index, practicalData().theory.length - 1));
  state.theoryIndex[key] = selected;
  state.theorySeen[key] = [...new Set([...(state.theorySeen[key] || []), selected])];
  saveState();
  renderTheory();
  updateProgress();
}

function illustrationSvg(type) {
  const start = `<svg viewBox="0 0 440 150" role="img" aria-label="${escapeHtml(type)} concept illustration" xmlns="http://www.w3.org/2000/svg"><defs><marker id="arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto"><path d="M0 0L6 3L0 6" fill="none" stroke="#8ba1bd" stroke-width="1.5"/></marker></defs>`;
  const terminal = `<rect x="144" y="37" width="172" height="77" rx="9" fill="#fff" stroke="#cbd8e8"/><rect x="144" y="37" width="172" height="18" rx="9" fill="#eaf0f8"/><circle cx="158" cy="46" r="3" fill="#ef9a8d"/><circle cx="168" cy="46" r="3" fill="#efc775"/><circle cx="178" cy="46" r="3" fill="#8bc7a7"/><text x="164" y="77" fill="#71829a" font-family="monospace" font-size="12">&gt; </text><text x="180" y="77" fill="#2563eb" font-family="monospace" font-size="12">Hello, World!</text><path d="M164 90h68" stroke="#dce4ef" stroke-width="2"/>`;
  const end = "</svg>";
  if (type === "output") {
    return `${start}<rect x="28" y="48" width="83" height="54" rx="8" fill="#fff" stroke="#cbd8e8"/><text x="69" y="71" text-anchor="middle" fill="#48607e" font-family="sans-serif" font-size="12">string</text><text x="69" y="88" text-anchor="middle" fill="#253953" font-family="monospace" font-size="11">"Hello..."</text><path d="M112 75h25" stroke="#8ba1bd" stroke-width="2" marker-end="url(#arrow)"/><circle class="flow-dot" cx="123" cy="75" r="4" fill="#2563eb"/>${terminal}<text x="220" y="133" text-anchor="middle" fill="#60738c" font-family="sans-serif" font-size="11">A string moves into the output stream</text>${end}`;
  }
  if (type === "entry") {
    return `${start}<rect x="76" y="40" width="92" height="80" rx="7" fill="#f3f7fd" stroke="#b9c9de"/><rect x="94" y="57" width="56" height="63" rx="4" fill="#fff" stroke="#8da7c7"/><circle cx="139" cy="91" r="2" fill="#2563eb"/><path d="M169 78h57" stroke="#8ba1bd" stroke-width="2" marker-end="url(#arrow)"/><circle class="flow-dot" cx="190" cy="78" r="4" fill="#2563eb"/>${terminal}<text x="123" y="33" text-anchor="middle" fill="#60738c" font-family="sans-serif" font-size="11">runtime enters main</text>${end}`;
  }
  if (type === "class" || type === "block") {
    return `${start}<rect class="pulse" x="125" y="27" width="190" height="96" rx="9" fill="#fff" stroke="#8fa9c9" stroke-width="2"/><rect x="143" y="43" width="154" height="19" rx="4" fill="#eaf1fb"/><path d="M155 76h65M155 91h112" stroke="#b9c8db" stroke-width="4" stroke-linecap="round"/><path d="M112 33v84M327 33v84" stroke="#d7e1ef" stroke-width="2" stroke-dasharray="4 5"/><text x="220" y="140" text-anchor="middle" fill="#60738c" font-family="sans-serif" font-size="11">A block keeps related instructions together</text>${end}`;
  }
  if (type === "return") {
    return `${start}<rect x="151" y="37" width="138" height="75" rx="8" fill="#fff" stroke="#b8c9de"/><text x="220" y="67" text-anchor="middle" fill="#526986" font-family="monospace" font-size="13">main()</text><path d="M220 74v29" stroke="#8ba1bd" stroke-width="2" marker-end="url(#arrow)"/><rect x="188" y="105" width="64" height="23" rx="11" fill="#edf5ff" stroke="#a9c1e6"/><text x="220" y="121" text-anchor="middle" fill="#2563eb" font-family="monospace" font-size="12">status 0</text><text x="220" y="23" text-anchor="middle" fill="#60738c" font-family="sans-serif" font-size="11">completion status returns to environment</text>${end}`;
  }
  return `${start}<rect x="133" y="35" width="174" height="80" rx="9" fill="#fff" stroke="#cbd8e8"/><path d="M152 57h133M152 76h96M152 95h112" stroke="#ccd7e5" stroke-width="5" stroke-linecap="round"/><path d="M114 34v82M326 34v82" stroke="#8fa9c9" stroke-width="2"/><circle class="flow-dot" cx="112" cy="74" r="4" fill="#2563eb"/><text x="220" y="137" text-anchor="middle" fill="#60738c" font-family="sans-serif" font-size="11">Declarations are available before they are used</text>${end}`;
}

function renderTheory() {
  const practical = practicalData();
  const index = theoryIndex();
  const line = practical.theory[index];
  const container = document.querySelector("#theory-content");
  container.innerHTML = `
    <div class="section-heading"><div><h2>Understand each line</h2><p>Select any source line to explore its purpose, key syntax, and the idea behind it.</p></div><span class="eyebrow-small">${escapeHtml(languageData().name)} · ${practical.sourceLines.length} lines</span></div>
    <div class="lesson-columns">
      <section class="source-panel" aria-label="Selectable source code">
        <div class="panel-heading"><h3>Complete source code</h3><span class="subtle-label">${escapeHtml(languageData().fileName)}</span></div>
        <div class="source-lines">${practical.sourceLines.map((sourceLine, lineIndex) => `<button class="source-line${lineIndex === index ? " is-selected" : ""}" type="button" data-line="${lineIndex}" aria-pressed="${lineIndex === index}"><span class="line-number">${String(lineIndex + 1).padStart(2, "0")}</span><code>${escapeHtml(sourceLine || " ")}</code></button>`).join("")}</div>
      </section>
      <section class="explanation-panel" aria-live="polite">
        <div class="panel-heading"><h3>Line ${String(index + 1).padStart(2, "0")} explained</h3><span class="subtle-label">Concept illustration</span></div>
        <div class="explanation-body">
          <span class="concept-tag">${escapeHtml(line.illustration)}</span>
          <h3>${escapeHtml(practical.sourceLines[index].trim() || "Program structure")}</h3>
          <p>${escapeHtml(line.meaning)}</p>
          <div class="illustration">${illustrationSvg(line.illustration)}</div>
          <p class="level-note">${escapeHtml(line.concept)}</p>
          <div class="keyword-list" aria-label="Important keywords and symbols">${line.keywords.map((keyword) => `<span class="keyword-chip">${escapeHtml(keyword)}</span>`).join("")}</div>
        </div>
      </section>
    </div>
    <div class="step-controls">
      <button class="button button-sm" type="button" data-theory-action="play">▶ Play</button>
      <button class="button button-sm" type="button" data-theory-action="pause">Ⅱ Pause</button>
      <button class="button button-sm" type="button" data-theory-action="previous" ${index === 0 ? "disabled" : ""}>← Previous step</button>
      <button class="button button-sm" type="button" data-theory-action="next" ${index === practical.theory.length - 1 ? "disabled" : ""}>Next step →</button>
      <button class="button button-quiet button-sm" type="button" data-theory-action="reset">Reset</button>
      <span class="step-indicator">Step ${index + 1} of ${practical.theory.length}</span>
    </div>`;
  container.onclick = handleTheoryClick;
}

function handleTheoryClick(event) {
  const lineButton = event.target.closest("[data-line]");
  if (lineButton) {
    selectTheoryLine(Number(lineButton.dataset.line));
    return;
  }
  const actionButton = event.target.closest("[data-theory-action]");
  if (!actionButton) return;
  const action = actionButton.dataset.theoryAction;
  if (action === "play") {
    clearInterval(intervalId);
    intervalId = setInterval(() => {
      const current = theoryIndex();
      if (current >= practicalData().theory.length - 1) {
        clearInterval(intervalId);
        intervalId = null;
        return;
      }
      selectTheoryLine(current + 1);
    }, 2200);
  }
  if (action === "pause") {
    clearInterval(intervalId);
    intervalId = null;
  }
  if (action === "previous") selectTheoryLine(theoryIndex() - 1);
  if (action === "next") selectTheoryLine(theoryIndex() + 1);
  if (action === "reset") {
    clearInterval(intervalId);
    intervalId = null;
    const key = keyForLanguage();
    state.theoryIndex[key] = 0;
    state.theorySeen[key] = [];
    saveState();
    renderTheory();
    updateProgress();
  }
}

const SIMULATION_STAGES = [
  { title: "Program source", caption: "The program contains a statement that requests console output." },
  { title: "Output operation", caption: "The language's output function or stream prepares the text." },
  { title: "Console", caption: "The text is displayed. This is a visual lesson, not compiled execution." }
];

function simulationStep() {
  const step = Number(state.simulationStep[keyForLanguage()] || 0);
  return Math.min(Math.max(0, step), SIMULATION_STAGES.length);
}

function renderSimulation() {
  const practical = practicalData();
  const step = simulationStep();
  const container = document.querySelector("#simulation-content");
  const activeLine = practical.sourceLines.findIndex((line) => /print|cout|println/i.test(line));
  container.innerHTML = `
    <div class="section-heading"><div><h2>Follow the output</h2><p>Trace how this program's output statement sends text to the console, one step at a time.</p></div><span class="eyebrow-small">Interactive visual</span></div>
    <div class="simulation-grid">
      <section class="source-panel" aria-label="Program execution source">
        <div class="panel-heading"><h3>Program source</h3><span class="subtle-label">${escapeHtml(languageData().fileName)}</span></div>
        <div class="sim-code">${practical.sourceLines.map((line, index) => `<div class="sim-code-line${index === activeLine && step > 0 ? " is-current" : ""}"${index === activeLine && step > 0 ? ' aria-current="step"' : ""}><span class="line-number">${String(index + 1).padStart(2, "0")}</span><code>${escapeHtml(line || " ")}</code></div>`).join("")}</div>
      </section>
      <section class="sim-panel">
        <div class="panel-heading"><h3>Execution visualization</h3><span class="subtle-label">No input required</span></div>
        <div class="sim-workbench">
          <div class="sim-stage" aria-label="Text moving from program source to console">
            <div class="sim-node${step === 0 ? " is-active" : ""}">Program<span class="sim-node-value">source</span></div>
            <span class="sim-arrow" aria-hidden="true">→</span>
            <div class="sim-node${step === 1 ? " is-active" : ""}">Output<span class="sim-node-value">${step >= 1 ? "Hello, World!" : "waiting"}</span></div>
            <span class="sim-arrow" aria-hidden="true">→</span>
            <div class="sim-node${step >= 2 ? " is-active" : ""}">Console<span class="sim-node-value">${step >= 2 ? "Hello, World!" : "empty"}</span></div>
          </div>
          <p class="sim-caption">${escapeHtml(step === 0 ? SIMULATION_STAGES[0].caption : step === 1 ? SIMULATION_STAGES[1].caption : SIMULATION_STAGES[2].caption)}</p>
          <div class="step-controls">
            <button class="button button-sm" type="button" data-sim-action="play">▶ Play</button>
            <button class="button button-sm" type="button" data-sim-action="pause">Ⅱ Pause</button>
            <button class="button button-sm" type="button" data-sim-action="back" ${step === 0 ? "disabled" : ""}>← Back</button>
            <button class="button button-sm" type="button" data-sim-action="next" ${step === SIMULATION_STAGES.length ? "disabled" : ""}>Next step →</button>
            <button class="button button-quiet button-sm" type="button" data-sim-action="reset">Reset</button>
            <label class="sim-speed">Speed <input type="range" min="1" max="5" value="${escapeHtml(state.simulationSpeed[keyForLanguage()] || "3")}" data-sim-speed aria-label="Simulation speed"></label>
            <span class="step-indicator">Step ${Math.min(step + 1, SIMULATION_STAGES.length)} of ${SIMULATION_STAGES.length}</span>
          </div>
          <div class="sim-banner">Educational visualization only. No compiler is connected; this does not execute edited source code.</div>
        </div>
      </section>
    </div>`;
  container.onclick = handleSimulationClick;
  const slider = container.querySelector("[data-sim-speed]");
  slider.addEventListener("input", () => {
    state.simulationSpeed[keyForLanguage()] = slider.value;
    saveState();
    if (intervalId && state.page === "simulation") startSimulationPlayback();
  });
}

function setSimulationStep(step) {
  const key = keyForLanguage();
  state.simulationStep[key] = Math.max(0, Math.min(step, SIMULATION_STAGES.length));
  saveState();
  renderSimulation();
  updateProgress();
}

function handleSimulationClick(event) {
  const button = event.target.closest("[data-sim-action]");
  if (!button) return;
  const action = button.dataset.simAction;
  if (action === "play") startSimulationPlayback();
  if (action === "pause") {
    clearInterval(intervalId);
    intervalId = null;
  }
  if (action === "back") setSimulationStep(simulationStep() - 1);
  if (action === "next") setSimulationStep(simulationStep() + 1);
  if (action === "reset") {
    clearInterval(intervalId);
    intervalId = null;
    setSimulationStep(0);
  }
}

function startSimulationPlayback() {
  clearInterval(intervalId);
  const speedValue = Number(state.simulationSpeed[keyForLanguage()] || 3);
  intervalId = setInterval(() => {
    const current = simulationStep();
    if (current >= SIMULATION_STAGES.length) {
      clearInterval(intervalId);
      intervalId = null;
      return;
    }
    setSimulationStep(current + 1);
  }, 3100 - speedValue * 500);
}

function getDraft(type, initial) {
  const key = keyForLanguage(type);
  if (state.drafts[key] === undefined) state.drafts[key] = initial;
  return state.drafts[key];
}

function renderDebug() {
  const practical = practicalData();
  const key = keyForLanguage();
  const completed = Boolean(state.debugComplete[key]);
  const initial = practical.debugLines.join("\n");
  const code = getDraft("debug", initial);
  const feedback = completed
    ? feedbackMessage("Repair accepted by the educational check. The expected program behavior is shown below; no compilation occurred.", "success")
    : "";
  document.querySelector("#debug-content").innerHTML = `
    <div class="section-heading"><div><h2>Debugging lab</h2><p>Inspect the complete program, find the fault, and repair the source. The faulty statement is not identified for you.</p></div><span class="eyebrow-small">Repair challenge</span></div>
    <div class="debug-layout">
      <section class="work-panel">
        <div class="panel-heading"><h3>Incorrect program</h3><span class="subtle-label">${escapeHtml(languageData().fileName)}</span></div>
        <div class="panel-body">
          ${codeEditor({ id: "debug-editor", label: "Editable debugging challenge source code", value: code, disabled: completed, language: state.language })}
          <div class="action-row">
            <button class="button button-primary" type="button" data-debug-action="check" ${completed ? "disabled" : ""}>Check repair</button>
            <button class="button" type="button" data-debug-action="reset">Reset code</button>
            <span class="level-note">Attempts: ${Number(state.debugAttempts[key] || 0)}</span>
          </div>
          <div id="debug-feedback">${feedback}</div>
          ${consolePanel({ title: "Educational output preview", status: "Not compiled", output: completed ? "Hello, World!" : "Repair the program to see its expected behavior.", empty: !completed })}
        </div>
      </section>
      <aside class="instruction-card">
        <h3>How to approach this</h3>
        <p>Read the program as a whole. Compare function names, punctuation, and the expected message with what you learned in the other pages.</p>
        <p>Make a repair, then use <strong>Check repair</strong>. Feedback appears only after your attempt.</p>
        <div class="demo-notice"><strong>Educational demo:</strong> repair checking compares the edited text with the reference solution. No compiler or diagnostic service is connected.</div>
      </aside>
    </div>`;
  const editor = document.querySelector("#debug-editor");
  enhanceCodeEditor(editor);
  editor.addEventListener("input", () => {
    state.drafts[keyForLanguage("debug")] = editor.value;
    saveState();
  });
  document.querySelector("#debug-content").onclick = handleDebugClick;
}

function handleDebugClick(event) {
  const button = event.target.closest("[data-debug-action]");
  if (!button) return;
  const action = button.dataset.debugAction;
  const key = keyForLanguage();
  const practical = practicalData();
  if (action === "reset") {
    state.drafts[keyForLanguage("debug")] = practical.debugLines.join("\n");
    state.debugAttempts[key] = 0;
    state.debugComplete[key] = false;
    saveState();
    renderDebug();
  }
  if (action === "check") {
    const editor = document.querySelector("#debug-editor");
    state.drafts[keyForLanguage("debug")] = editor.value;
    if (codeMatches(editor.value, practical.sourceLines.join("\n"))) {
      state.debugComplete[key] = true;
      state.debugAttempts[key] = Number(state.debugAttempts[key] || 0) + 1;
      saveState();
      renderDebug();
      updateProgress();
      announce("Debugging challenge repaired.");
    } else {
      state.debugAttempts[key] = Number(state.debugAttempts[key] || 0) + 1;
      saveState();
      document.querySelector("#debug-feedback").innerHTML = `<div class="feedback-message error" role="status">${escapeHtml(practical.debugFeedback)} Make another repair and try again.</div>`;
      announce(practical.debugFeedback);
    }
  }
}

function renderPractice() {
  const practical = practicalData();
  const key = keyForLanguage();
  const tests = practical.practice.samples;
  const code = getDraft("practice", "");
  const backendReady = hasCompilerBackend();
  const busy = Boolean(state.practiceBusy[key]);
  const storedResult = state.practiceResults[key];
  const result = storedResult?.result;
  const requestError = storedResult?.error;
  const consoleText = requestError
    ? `Compiler request failed: ${requestError}`
    : result
      ? result.execution.stdout || "(no output)"
      : busy
        ? "Compiler request in progress..."
        : "No program has been run. Actual execution is disabled.";
  const consoleStatus = requestError
    ? "Compiler request error"
    : result
      ? result.compile.success
        ? result.execution.success ? "Execution completed" : "Runtime error"
        : "Compilation failed"
      : busy
        ? "Running"
        : backendReady
          ? "Ready"
          : "Compiler unavailable";
  const displayedTests = result
    ? result.tests.map((test, index) => testCaseResult({ index: index + 1, ...test })).join("")
    : tests.map((sample, index) => sampleTestCase({ index: index + 1, input: sample.input, output: sample.output })).join("");
  const diagnostics = result?.compile?.diagnostics?.length
    ? `<div class="feedback-message error" role="status">${result.compile.diagnostics.map(escapeHtml).join("<br>")}</div>`
    : "";
  const completionLabel = state.practiceComplete[key]
    ? "Complete · all compiler-backed tests passed."
    : requestError
      ? "Incomplete · compiler request failed."
      : busy
        ? "In progress · awaiting compiler results."
        : result && !result.compile.success
          ? "Incomplete · compilation failed."
          : result && !result.execution.success
            ? "Incomplete · program execution failed."
            : result
              ? "Incomplete · review the test case results."
              : "Waiting for compiler-backed test execution.";
  document.querySelector("#practice-content").innerHTML = `
    <div class="section-heading"><div><h2>${escapeHtml(practical.practice.title)}</h2><p>Apply the same output concept to a new problem. Start with a blank editor—no solution is provided.</p></div><span class="eyebrow-small">Independent practice</span></div>
    <div class="practice-layout">
      <section class="work-panel">
        <div class="panel-heading"><h3>Your ${escapeHtml(languageData().name)} solution</h3><span class="subtle-label">${escapeHtml(languageData().fileName)}</span></div>
        <div class="panel-body">
          ${codeEditor({ id: "practice-editor", label: `Write your ${languageData().name} solution`, value: code, className: "practice-editor", placeholder: "Write your solution here...", disabled: busy, language: state.language })}
          <div class="action-row">
            <button class="button button-primary" type="button" data-practice-action="run" ${!backendReady || busy ? "disabled" : ""} title="${backendReady ? "Compile and run using the configured secure backend" : "Connect a same-origin compiler backend to enable execution"}">Compile &amp; Run</button>
            <button class="button" type="button" data-practice-action="clear" ${busy ? "disabled" : ""}>Clear code</button>
            <span class="backend-inline">${backendReady ? "Compiler connected" : "Compiler unavailable"}</span>
          </div>
          ${consolePanel({ title: "Console", status: consoleStatus, output: consoleText, empty: !result })}
          ${diagnostics}
          <div class="test-results" aria-label="Sample test cases">${displayedTests}</div>
          <p class="completion-status">Completion status: ${completionLabel}</p>
        </div>
      </section>
      <aside class="spec-card">
        <h3>Problem statement</h3>
        <p>${escapeHtml(practical.practice.statement)}</p>
        <div class="spec-section"><span class="spec-label">Input</span><p>${escapeHtml(practical.practice.input)}</p></div>
        <div class="spec-section"><span class="spec-label">Output</span><p>${escapeHtml(practical.practice.output)}</p></div>
        <div class="spec-section"><span class="spec-label">Sample case</span>${tests.map((sample) => `<div class="sample-box">Input<br>${escapeHtml(sample.input)}<br><br>Output<br>${escapeHtml(sample.output)}</div>`).join("")}</div>
        <div class="demo-notice">${backendReady ? "<strong>Compiler connected.</strong> This request is sent to the configured same-origin backend." : "<strong>Compiler backend not connected.</strong> Run and test-case execution are disabled. The sample is a problem specification, not a result."}</div>
        <button class="button button-sm" type="button" disabled title="Only Practical 001 is included in this release">Next practical →</button>
      </aside>
    </div>`;
  const editor = document.querySelector("#practice-editor");
  enhanceCodeEditor(editor);
  editor.addEventListener("input", () => {
    state.drafts[keyForLanguage("practice")] = editor.value;
    state.practiceResults[key] = null;
    state.practiceComplete[key] = false;
    const output = document.querySelector("#practice-content .console-output");
    output.textContent = backendReady
      ? "Source changed. Run again to refresh the compiler results."
      : "No program has been run. Actual execution is disabled.";
    output.classList.add("is-empty");
    document.querySelector("#practice-content .console-heading .backend-inline").textContent = backendReady ? "Ready to run" : "Compiler unavailable";
    document.querySelector("#practice-content .test-results").innerHTML = tests
      .map((sample, index) => sampleTestCase({ index: index + 1, input: sample.input, output: sample.output }))
      .join("");
    const diagnosticsElement = document.querySelector("#practice-content .feedback-message");
    if (diagnosticsElement) diagnosticsElement.remove();
    document.querySelector("#practice-content .completion-status").textContent = "Completion status: waiting for compiler-backed test execution.";
    saveState();
    updateProgress();
  });
  document.querySelector("#practice-content").onclick = handlePracticeAction;
}

async function handlePracticeAction(event) {
  const button = event.target.closest("[data-practice-action]");
  if (!button) return;
  const action = button.dataset.practiceAction;
  const key = keyForLanguage();
  const editor = document.querySelector("#practice-editor");
  if (action === "clear") {
    editor.value = "";
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    editor.focus();
    return;
  }
  if (action !== "run" || !hasCompilerBackend()) return;

  const practical = practicalData();
  const request = {
    language: state.language,
    source: editor.value,
    stdin: "",
    tests: practical.practice.samples.map((sample) => ({
      input: sample.input,
      expectedOutput: sample.output
    }))
  };
  state.drafts[keyForLanguage("practice")] = editor.value;
  state.practiceBusy[key] = true;
  state.practiceComplete[key] = false;
  state.practiceResults[key] = null;
  saveState();
  renderPractice();
  try {
    const result = await compileAndRun(request);
    state.practiceResults[key] = { result };
    state.practiceComplete[key] = result.compile.success &&
      result.execution.success &&
      result.tests.length === request.tests.length &&
      result.tests.every((test) => test.passed);
  } catch (error) {
    console.error("Compiler request failed.", error);
    state.practiceResults[key] = { error: error.message };
    state.practiceComplete[key] = false;
  } finally {
    state.practiceBusy[key] = false;
    saveState();
    renderPractice();
    updateProgress();
  }
}

function handleTabs() {
  document.querySelector(".tabs").addEventListener("click", (event) => {
    const button = event.target.closest("[data-page]");
    if (!button) return;
    clearInterval(intervalId);
    intervalId = null;
    setPage(button.dataset.page);
  });
  document.querySelector(".tabs").addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    const currentIndex = PAGES.indexOf(state.page);
    let nextIndex = currentIndex;
    if (event.key === "ArrowLeft") nextIndex = (currentIndex + PAGES.length - 1) % PAGES.length;
    if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % PAGES.length;
    if (event.key === "Home") nextIndex = 0;
    if (event.key === "End") nextIndex = PAGES.length - 1;
    event.preventDefault();
    setPage(PAGES[nextIndex], true);
  });
}

function handleHeader() {
  document.querySelector(".language-switch").addEventListener("click", (event) => {
    const button = event.target.closest("[data-language]");
    if (!button) return;
    clearInterval(intervalId);
    intervalId = null;
    state.language = LANGUAGE_KEYS.includes(button.dataset.language) ? button.dataset.language : "c";
    state.chapter = "1";
    state.practical = "001";
    saveState();
    render();
  });
  elements.chapter.addEventListener("change", () => {
    elements.chapter.value = "1";
    announce("Only Chapter 01 is available in this release.");
  });
  elements.fullscreen.addEventListener("click", async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await elements.lab.requestFullscreen();
    } catch (error) {
      console.error("Could not change presentation mode.", error);
      announce("Full-screen presentation is unavailable in this browser.");
    }
  });
  document.addEventListener("fullscreenchange", () => {
    const active = Boolean(document.fullscreenElement);
    elements.fullscreen.querySelector(".fullscreen-label").textContent = active ? "Exit" : "Present";
    elements.fullscreen.setAttribute("aria-label", active ? "Exit full-screen presentation" : "Enter full-screen presentation");
  });
}

async function initialize() {
  try {
    const response = await fetch("./data/practicals.json");
    if (!response.ok) throw new Error(`Curriculum request failed with status ${response.status}.`);
    curriculum = await response.json();
    if (!curriculum.languages || !LANGUAGE_KEYS.every((key) => curriculum.languages[key]?.practicals?.length)) {
      throw new Error("The curriculum data is missing a supported language or practical.");
    }
    if (!LANGUAGE_KEYS.includes(state.language)) state.language = "c";
    if (!PAGES.includes(state.page)) state.page = "game";
    handleTabs();
    handleHeader();
    render();
  } catch (error) {
    console.error("Could not initialize Programming Virtual Lab.", error);
    document.querySelector("#game-content").innerHTML = `<div class="feedback-message error" role="alert">The lesson data could not be loaded. Launch this project through a local web server and confirm that <code>data/practicals.json</code> is available.</div>`;
  }
}

initialize();
