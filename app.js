"use strict";

const { Challenge, Walkthrough, PEG_NAMES, LEVELS, minimumMoves } = Hanoi;
const challenge = new Challenge();

const byId = (id) => document.getElementById(id);
const ui = {
  board: byId("board"),
  heading: byId("board-heading"),
  instruction: byId("board-instruction"),
  pegs: Array.from(document.querySelectorAll("[data-peg]")),
  roleNames: ["Source", "Spare", "Target"],
  disks: byId("disks"),
  modes: Array.from(document.querySelectorAll("[data-mode]")),
  levels: Array.from(document.querySelectorAll("[data-disks]")),
  stacks: ["stack-a", "stack-b", "stack-c"].map(byId),
  operations: byId("operations"),
  count: byId("count"),
  countLabel: byId("count-label"),
  minimum: byId("minimum"),
  feedback: byId("feedback"),
  playActions: byId("play-actions"),
  learnActions: byId("learn-actions"),
  playPanel: byId("play-panel"),
  learnPanel: byId("learn-panel"),
  history: byId("history"),
  emptyLog: byId("empty-log"),
  sequence: byId("sequence"),
  sequenceCount: byId("sequence-count"),
  call: byId("recursive-call"),
  explanation: byId("recursive-explanation"),
  hint: byId("hint"),
  undo: byId("undo"),
  restart: byId("restart"),
  previous: byId("previous"),
  next: byId("next"),
  autoplay: byId("autoplay"),
  pause: byId("pause"),
  clockPanel: byId("clock-panel"),
  clockValue: byId("clock-value"),
  clockStatus: byId("clock-status"),
  urgentWarning: byId("urgent-warning"),
  start: byId("start"),
  summary: byId("summary"),
  victory: byId("victory"),
  victoryText: byId("victory-text"),
  victoryNext: byId("victory-next"),
  victoryDismiss: byId("victory-dismiss"),
  timeUp: byId("time-up"),
  summaryDismiss: byId("summary-dismiss"),
};

let mode = "play";
let clock = challenge.clock();
let walkthrough = new Walkthrough(challenge);
let hintPreview = null;
let playFeedback = { text: "Press Start Challenge to begin.", kind: "normal" };
let lastPlayMove = null;
let lastLearningMove = null;
let clockTimer = null;
let autoplayTimer = null;
let visibleWalkthrough = null;
let visibleLogTail = null;
let motion = null;
let movingDisk = null;

function writeText(node, value) {
  const text = String(value);
  if (node.textContent !== text) node.textContent = text;
}

function phaseIsActive() {
  return updateClock().phase === "active";
}

function updateClock() {
  const previous = clock;
  clock = challenge.clock();
  const seconds = Math.ceil(clock.remainingMs / 1000);
  const minutesPart = String(Math.floor(seconds / 60)).padStart(2, "0");
  const secondsPart = String(seconds % 60).padStart(2, "0");
  writeText(ui.clockValue, `${minutesPart}:${secondsPart}`);

  const expired = clock.phase === "expired";
  const warning = expired ? "up" : clock.warning;
  const statuses = {
    ready: "",
    active: "Challenge running",
    five: "Five minutes left",
    one: "One minute left",
    up: "",
  };
  ui.clockPanel.dataset.warning = warning ?? "";
  ui.clockStatus.setAttribute("aria-hidden", String(warning === "one"));
  writeText(ui.clockStatus, statuses[warning ?? clock.phase]);
  writeText(ui.urgentWarning, warning === "one" ? "One minute left in the challenge." : "");

  ui.start.hidden = expired;
  ui.start.disabled = clock.phase !== "ready";
  ui.summary.hidden = !expired;

  if (expired && previous.phase !== "expired") showFinalSummary();
  return clock;
}

function scheduleClock() {
  clearTimeout(clockTimer);
  const current = updateClock();
  if (current.phase === "active") {
    // Wake on the next visible second, then read the original deadline again.
    const delay = current.remainingMs % 1000 || 1000;
    clockTimer = setTimeout(scheduleClock, delay);
  }
}

function describeMove({ disk, from, to }) {
  return `Disk ${disk} from Peg ${PEG_NAMES[from]} to Peg ${PEG_NAMES[to]}`;
}

function stopMotion() {
  if (motion) motion.cancel();
  if (movingDisk) movingDisk.classList.remove("in-motion");
  motion = null;
  movingDisk = null;
}

function drawBoard(board, highlight, moveDisk, snap) {
  const diskCount = challenge.difficulty;
  if (snap || moveDisk || ui.disks.childElementCount !== diskCount) stopMotion();

  if (ui.disks.childElementCount !== diskCount) {
    const disks = Array.from({ length: diskCount }, (_, index) => {
      const disk = document.createElement("span");
      disk.className = "disk";
      disk.dataset.disk = index + 1;
      disk.textContent = index + 1;
      return disk;
    });
    ui.disks.replaceChildren(...disks);
  }

  const animateDisk = moveDisk ? ui.disks.children[moveDisk - 1] : null;
  const first = animateDisk?.getBoundingClientRect();
  board.forEach((stack, peg) => {
    const top = stack.at(-1);
    const button = ui.pegs[peg];
    const selected = highlight.selected === peg;
    button.classList.toggle("is-selected", selected);
    button.classList.toggle("hint-from", highlight.hint?.from === peg);
    button.classList.toggle("hint-to", highlight.hint?.to === peg);
    button.setAttribute("aria-pressed", String(selected));
    button.setAttribute(
      "aria-label",
      `Peg ${PEG_NAMES[peg]}, ${ui.roleNames[peg]}, ${top ? `top disk ${top}` : "empty"}`,
    );
    stack.forEach((number, level) => {
      const disk = ui.disks.children[number - 1];
      disk.style.setProperty("--peg", peg);
      disk.style.setProperty("--level", level);
      disk.classList.toggle("is-selected", selected && number === top);
      disk.classList.toggle("is-hint", !selected && highlight.hint?.disk === number);
    });
    writeText(ui.stacks[peg], `[${stack.join(", ")}]`);
  });

  if (!animateDisk || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const last = animateDisk.getBoundingClientRect();
  const dx = first.left - last.left;
  const dy = first.top - last.top;
  const raised = ui.board.getBoundingClientRect().top + 11 - last.top;
  animateDisk.classList.add("in-motion");
  movingDisk = animateDisk;
  const animation = animateDisk.animate(
    [
      { transform: `translate(${dx}px, ${dy}px)` },
      { transform: `translate(${dx}px, ${raised}px)`, offset: 0.25 },
      { transform: `translate(0, ${raised}px)`, offset: 0.72 },
      { transform: "translate(0, 0)" },
    ],
    { duration: 340, easing: "ease-in-out" },
  );
  motion = animation;
  animation.onfinish = () => {
    if (motion === animation) stopMotion();
  };
}

function drawOperations(move) {
  if (!move) {
    ui.operations.innerHTML = "<code>peek()</code> reads the top disk.";
    return;
  }

  const pop = document.createElement("code");
  const push = document.createElement("code");
  pop.textContent = `pop() → ${move.disk}`;
  push.textContent = `push(${move.disk})`;
  ui.operations.replaceChildren(
    `Peg ${PEG_NAMES[move.from]} `, pop, ` · Peg ${PEG_NAMES[move.to]} `, push,
  );
}

function drawHistory() {
  const entries = challenge.audit;
  const tail = entries.at(-1) ?? null;
  if (tail === visibleLogTail) return;
  visibleLogTail = tail;

  const rows = entries.map((entry) => {
    const item = document.createElement("li");
    item.dataset.kind = entry.kind;
    if (entry.kind === "move") {
      item.textContent = `Move ${entry.number}: ${describeMove(entry.move)}`;
    } else if (entry.kind === "undo") {
      item.textContent = `Undo: ${describeMove(entry.move)}`;
    } else {
      item.textContent = `Blocked: ${entry.error}`;
    }
    return item;
  });

  ui.emptyLog.hidden = rows.length > 0;
  ui.history.hidden = rows.length === 0;
  ui.history.replaceChildren(...rows);
  ui.history.scrollTop = ui.history.scrollHeight;
}

function drawWalkthrough() {
  if (visibleWalkthrough !== walkthrough) {
    visibleWalkthrough = walkthrough;
    const rows = walkthrough.steps.map((step, index) => {
      const item = document.createElement("li");
      const prefix = document.createElement("strong");
      prefix.textContent = `${index + 1}. `;
      item.append(prefix, describeMove(step));
      return item;
    });
    ui.sequence.replaceChildren(...rows);
    writeText(ui.sequenceCount, `${rows.length} moves`);
  }

  const step = walkthrough.steps[walkthrough.index - 1];
  const current = ui.sequence.children[walkthrough.index - 1];
  const preceding = ui.sequence.querySelector('[aria-current="step"]');
  if (preceding && preceding !== current) preceding.removeAttribute("aria-current");
  if (current) {
    current.setAttribute("aria-current", "step");
    const list = ui.sequence.getBoundingClientRect();
    const row = current.getBoundingClientRect();
    if (row.top < list.top) ui.sequence.scrollTop += row.top - list.top;
    else if (row.bottom > list.bottom) ui.sequence.scrollTop += row.bottom - list.bottom;
  } else {
    ui.sequence.scrollTop = 0;
  }

  if (!step) {
    const n = challenge.difficulty;
    writeText(ui.call, `H(${n}, A, C, B)`);
    writeText(ui.explanation, `Move ${n - 1} disks from A to B, move Disk ${n} from A to C, then move ${n - 1} disks from B to C.`);
  } else {
    const { disk, from, to, spare, depth } = step;
    writeText(ui.call, `H(${disk}, ${PEG_NAMES[from]}, ${PEG_NAMES[to]}, ${PEG_NAMES[spare]}) · depth ${depth}`);
    writeText(ui.explanation, disk === 1
      ? "Base case: move one disk directly, then return to the calling frame."
      : `The first call has moved ${disk - 1} disks to Peg ${PEG_NAMES[spare]}. Move Disk ${disk}, then recurse to move that smaller tower onto Peg ${PEG_NAMES[to]}.`);
  }
}

function learningFeedback() {
  if (clock.phase === "ready") return "Start the challenge to step through the solution.";
  if (walkthrough.atEnd) return "Solution complete. Use Previous to review a step.";
  if (walkthrough.index === 0) return "Choose Next to see the first move or start Autoplay.";
  const step = walkthrough.steps[walkthrough.index - 1];
  return `Step ${walkthrough.index}: ${describeMove(step)}.`;
}

function render(moveDisk = null, snap = false) {
  const learning = mode === "learn";
  const active = clock.phase === "active";
  const expired = clock.phase === "expired";
  const autoplaying = autoplayTimer !== null;
  const board = learning ? walkthrough.board : challenge.board;
  drawBoard(board, {
    selected: learning ? null : challenge.selected,
    hint: learning || !active ? null : hintPreview,
  }, moveDisk, snap);
  drawOperations(learning ? lastLearningMove : lastPlayMove);

  ui.pegs.forEach((button) => { button.disabled = !active || learning || challenge.solved; });
  ui.modes.forEach((button) => {
    button.disabled = expired;
    button.setAttribute("aria-pressed", String(button.dataset.mode === mode));
  });
  ui.levels.forEach((button) => {
    button.disabled = expired;
    button.setAttribute("aria-pressed", String(Number(button.dataset.disks) === challenge.difficulty));
  });

  writeText(ui.heading, learning ? "Walkthrough" : "Puzzle board");
  writeText(ui.instruction, learning
    ? "Playback uses a separate board and the same clock."
    : "Move all disks from Peg A to Peg C.");
  writeText(ui.countLabel, learning ? "Step" : "Moves");
  writeText(ui.count, learning ? `${walkthrough.index} / ${walkthrough.steps.length}` : challenge.moves);
  writeText(ui.minimum, minimumMoves(challenge.difficulty));

  ui.playActions.hidden = learning;
  ui.playPanel.hidden = learning;
  ui.learnActions.hidden = !learning;
  ui.learnPanel.hidden = !learning;
  ui.hint.disabled = !active || challenge.solved;
  ui.undo.disabled = !active || challenge.moves === 0;
  ui.restart.disabled = !active;
  ui.previous.disabled = !active || walkthrough.index === 0;
  ui.next.disabled = !active || walkthrough.atEnd;
  ui.autoplay.disabled = !active || autoplaying || walkthrough.atEnd;
  ui.pause.disabled = !active || !autoplaying;

  writeText(ui.feedback, expired
    ? "Time's up! View the final summary for your results."
    : learning ? learningFeedback() : playFeedback.text);
  ui.feedback.dataset.kind = expired ? "error" : learning ? "normal" : playFeedback.kind;

  if (learning) drawWalkthrough();
  else drawHistory();
}

function writePlayFeedback(text, kind = "normal") {
  playFeedback = { text, kind };
}

function choosePeg(peg) {
  if (!phaseIsActive() || mode !== "play") return;
  const result = challenge.selectPeg(peg);
  if (!result) return;

  if (result.kind === "error") {
    writePlayFeedback(result.error, "error");
  } else if (result.kind === "cancelled") {
    writePlayFeedback("Selection cleared. Choose a source peg.");
  } else if (result.kind === "selected") {
    writePlayFeedback(`Disk ${result.disk} selected on Peg ${PEG_NAMES[peg]}. Choose a destination.`);
  } else {
    lastPlayMove = result.move;
    hintPreview = null;
    writePlayFeedback(result.solved ? "Tower completed on Peg C." : `Moved ${describeMove(result.move)}.`);
  }

  render(result.move?.disk);
  if (result.solved && phaseIsActive()) showVictory();
}

function resetPuzzle(disks) {
  updateClock();
  const oldDifficulty = challenge.difficulty;
  if (!challenge.resetPuzzle(disks)) return;
  stopAutoplay();
  hintPreview = null;
  lastPlayMove = null;
  if (oldDifficulty !== challenge.difficulty) {
    walkthrough = new Walkthrough(challenge);
    lastLearningMove = null;
  }
  writePlayFeedback(clock.phase === "ready"
    ? "Press Start Challenge to begin."
    : `${challenge.difficulty}-disk puzzle ready. Choose a source peg.`);
  render(null, true);
}

function stopAutoplay() {
  clearTimeout(autoplayTimer);
  autoplayTimer = null;
}

function stepWalkthrough(direction, manual) {
  if (!phaseIsActive() || mode !== "learn") return;
  if (manual) stopAutoplay();
  const index = walkthrough.index;
  const disk = walkthrough.step(direction);
  if (disk !== null) {
    const move = walkthrough.steps[Math.min(index, walkthrough.index)];
    lastLearningMove = direction === 1 ? move : { ...move, from: move.to, to: move.from };
  }
  render(disk);
}

function queueAutoplay() {
  if (!phaseIsActive() || mode !== "learn" || walkthrough.atEnd || autoplayTimer !== null) return;

  function tick() {
    autoplayTimer = null;
    if (!phaseIsActive() || mode !== "learn") return;
    if (walkthrough.index + 1 < walkthrough.steps.length) {
      autoplayTimer = setTimeout(tick, 1100);
    }
    stepWalkthrough(1, false);
  }

  autoplayTimer = setTimeout(tick, 1100);
  render();
}

function showVictory() {
  const n = challenge.difficulty;
  const minimum = minimumMoves(n);
  const extra = challenge.moves - minimum;
  const comparison = extra === 0 ? "That matches the minimum." : `That is ${extra} above the minimum.`;
  writeText(ui.victoryText, `You cleared ${n} disks in ${challenge.moves} moves. The minimum is ${minimum}. ${comparison} Use your remaining time to keep playing.`);
  writeText(ui.victoryNext, n === LEVELS.at(-1) ? "Play Again" : `Play ${n + 1} Disks`);
  if (!ui.victory.open) ui.victory.showModal();
}

function showFinalSummary() {
  stopAutoplay();
  stopMotion();
  clearTimeout(clockTimer);
  if (ui.victory.open) ui.victory.close();

  const result = challenge.summary();
  writeText(byId("summary-puzzles"), result.puzzlesCompleted);
  writeText(byId("summary-levels"), result.levelsCleared.length
    ? result.levelsCleared.map((level) => `${level} disks`).join(", ")
    : "None");
  writeText(byId("summary-moves"), result.totalMoves);
  writeText(byId("summary-hints"), result.hintsUsed);
  render();
  ui.timeUp.showModal();
}

ui.start.addEventListener("click", () => {
  if (!challenge.start()) return;
  writePlayFeedback("Choose a source peg. Only its top disk can move.");
  scheduleClock();
  render();
  (mode === "play" ? ui.pegs[0] : ui.next).focus({ preventScroll: true });
});

ui.modes.forEach((button) => {
  button.addEventListener("click", () => {
    if (updateClock().phase === "expired" || mode === button.dataset.mode) return;
    stopAutoplay();
    mode = button.dataset.mode;
    render(null, true);
  });
});

ui.levels.forEach((button) => {
  button.addEventListener("click", () => {
    const disks = Number(button.dataset.disks);
    if (disks !== challenge.difficulty) resetPuzzle(disks);
  });
});

ui.pegs.forEach((button, index) => {
  button.addEventListener("click", () => choosePeg(index));
});

ui.hint.addEventListener("click", () => {
  if (!phaseIsActive()) return;
  const hint = challenge.hint();
  if (!hint) return;
  hintPreview = hint;
  const unit = hint.distance === 1 ? "move" : "moves";
  writePlayFeedback(`Hint: move ${describeMove(hint)}. Shortest finish: ${hint.distance} ${unit} from here.`, "hint");
  render();
});

ui.undo.addEventListener("click", () => {
  if (!phaseIsActive()) return;
  const move = challenge.undo();
  if (!move) return;
  hintPreview = null;
  lastPlayMove = move;
  writePlayFeedback(`Undid the last move. Returned ${describeMove(move)}.`);
  render(move.disk);
});

ui.restart.addEventListener("click", () => { if (phaseIsActive()) resetPuzzle(); });
ui.previous.addEventListener("click", () => stepWalkthrough(-1, true));
ui.next.addEventListener("click", () => stepWalkthrough(1, true));
ui.autoplay.addEventListener("click", queueAutoplay);
ui.pause.addEventListener("click", () => {
  if (!phaseIsActive()) return;
  stopAutoplay();
  render();
  ui.autoplay.focus({ preventScroll: true });
});

ui.victoryNext.addEventListener("click", () => {
  if (!phaseIsActive()) return;
  ui.victory.close();
  resetPuzzle(Math.min(challenge.difficulty + 1, LEVELS.at(-1)));
  ui.pegs[0].focus({ preventScroll: true });
});
ui.victoryDismiss.addEventListener("click", () => ui.victory.close());
ui.summary.addEventListener("click", () => { if (!ui.timeUp.open) ui.timeUp.showModal(); });
ui.summaryDismiss.addEventListener("click", () => ui.timeUp.close());

document.addEventListener("visibilitychange", scheduleClock);
window.addEventListener("focus", scheduleClock);
window.addEventListener("pageshow", scheduleClock);

scheduleClock();
render();
