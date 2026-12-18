"use strict";

const Hanoi = (() => {
  const PEG_NAMES = Object.freeze(["A", "B", "C"]);
  const LEVELS = Object.freeze([3, 4, 5]);
  const TARGET = 2;
  const DURATION_MS = 20 * 60 * 1000;

  class Stack {
    #items;
    #size = 0;

    constructor(capacity) {
      this.#items = new Array(capacity).fill(null);
    }

    push(disk) {
      if (this.#size === this.#items.length) {
        throw new RangeError("Peg stack is full");
      }
      this.#items[this.#size] = disk;
      this.#size += 1;
    }

    pop() {
      if (this.isEmpty()) return null;
      this.#size -= 1;
      const disk = this.#items[this.#size];
      this.#items[this.#size] = null;
      return disk;
    }

    peek() {
      return this.isEmpty() ? null : this.#items[this.#size - 1];
    }

    isEmpty() {
      return this.#size === 0;
    }

    get size() {
      return this.#size;
    }

    snapshot() {
      return this.#items.slice(0, this.#size);
    }
  }

  function initialPegs(disks) {
    const pegs = PEG_NAMES.map(() => new Stack(disks));
    for (let disk = disks; disk >= 1; disk -= 1) {
      pegs[0].push(disk);
    }
    return pegs;
  }

  function snapshot(pegs) {
    return pegs.map((peg) => peg.snapshot());
  }

  function emptySourceMessage(peg) {
    return `Source peg contains no disks. Peg ${PEG_NAMES[peg]} is empty.`;
  }

  function transfer(pegs, from, to) {
    const disk = pegs[from].peek();
    if (disk === null) return { error: emptySourceMessage(from) };

    const targetTop = pegs[to].peek();
    if (targetTop !== null && disk > targetTop) {
      return {
        error: `Disk ${disk} cannot go on smaller Disk ${targetTop} on Peg ${PEG_NAMES[to]}.`,
      };
    }

    pegs[to].push(pegs[from].pop());
    return { move: { disk, from, to } };
  }

  function minimumMoves(disks) {
    return 2 ** disks - 1;
  }

  function buildSolution(disks) {
    if (!Number.isInteger(disks) || disks < 1) {
      throw new RangeError("The solver needs at least one disk");
    }
    const steps = [];

    // Each frame contributes its own move between the two smaller calls.
    function solve(count, from, to, spare, depth) {
      if (count === 1) {
        steps.push({ disk: 1, from, to, spare, depth });
        return;
      }

      solve(count - 1, from, spare, to, depth + 1);
      steps.push({ disk: count, from, to, spare, depth });
      solve(count - 1, spare, to, from, depth + 1);
    }

    solve(disks, 0, TARGET, 1, 1);
    return steps;
  }

  function findOptimalHint(board) {
    const positions = [];
    board.forEach((peg, index) => {
      peg.forEach((disk) => {
        positions[disk - 1] = index;
      });
    });

    const goal = String(TARGET).repeat(positions.length);
    const initial = positions.join("");
    if (initial === goal) return null;

    const queue = [{ positions, firstMove: null, distance: 0 }];
    const seen = new Set([initial]);

    // Every edge has cost one, so the first goal reached is a shortest route.
    for (let head = 0; head < queue.length; head += 1) {
      const current = queue[head];
      const tops = [null, null, null];
      current.positions.forEach((peg, index) => {
        if (tops[peg] === null) tops[peg] = index + 1;
      });

      for (let from = 0; from < PEG_NAMES.length; from += 1) {
        const disk = tops[from];
        if (disk === null) continue;

        for (let to = 0; to < PEG_NAMES.length; to += 1) {
          if (from === to || (tops[to] !== null && disk > tops[to])) continue;
          const next = current.positions.slice();
          next[disk - 1] = to;
          const key = next.join("");
          if (seen.has(key)) continue;

          const firstMove = current.firstMove ?? { disk, from, to };
          const distance = current.distance + 1;
          if (key === goal) return { ...firstMove, distance };

          seen.add(key);
          queue.push({ positions: next, firstMove, distance });
        }
      }
    }
    throw new Error("A legal Hanoi state always has a path to the target");
  }

  class Challenge {
    #now;
    #deadline = null;
    #phase = "ready";
    #difficulty = 3;
    #pegs = initialPegs(this.#difficulty);
    #selected = null;
    #history = [];
    #audit = [];
    #creditedAttempt = false;
    #levelsCleared = new Set();
    #puzzlesCompleted = 0;
    #totalMoves = 0;
    #hintsUsed = 0;

    constructor(now = Date.now) {
      this.#now = now;
    }

    get difficulty() {
      return this.#difficulty;
    }

    get selected() {
      return this.#selected;
    }

    get board() {
      return snapshot(this.#pegs);
    }

    get moves() {
      return this.#history.length;
    }

    get audit() {
      return this.#audit.slice();
    }

    get solved() {
      return this.#pegs[TARGET].size === this.#difficulty;
    }

    start() {
      if (this.#phase !== "ready") return false;
      this.#deadline = this.#now() + DURATION_MS;
      this.#phase = "active";
      return true;
    }

    clock() {
      let remainingMs = DURATION_MS;
      if (this.#deadline !== null) {
        remainingMs = this.#phase === "expired"
          ? 0
          : Math.max(0, this.#deadline - this.#now());

        if (remainingMs === 0) {
          this.#phase = "expired";
          this.#selected = null;
        }
      }

      let warning = null;
      if (this.#phase === "active") {
        if (remainingMs <= 60_000) warning = "one";
        else if (remainingMs <= 300_000) warning = "five";
      }
      return { remainingMs, phase: this.#phase, warning };
    }

    isActive() {
      return this.clock().phase === "active";
    }

    resetPuzzle(disks = this.#difficulty) {
      if (this.clock().phase === "expired" || !LEVELS.includes(disks)) return false;

      this.#difficulty = disks;
      this.#pegs = initialPegs(disks);
      this.#selected = null;
      this.#history = [];
      this.#audit = [];
      this.#creditedAttempt = false;
      return true;
    }

    selectPeg(peg) {
      if (!this.isActive() || this.solved || !Number.isInteger(peg) || !PEG_NAMES[peg]) {
        return null;
      }

      if (this.#selected === peg) {
        this.#selected = null;
        return { kind: "cancelled" };
      }

      if (this.#selected === null) {
        const disk = this.#pegs[peg].peek();
        if (disk === null) return this.#reject(emptySourceMessage(peg));
        this.#selected = peg;
        return { kind: "selected", disk, peg };
      }

      const result = transfer(this.#pegs, this.#selected, peg);
      if (result.error) return this.#reject(result.error);

      const { move } = result;
      this.#selected = null;
      this.#history.push(move);
      this.#audit.push({ kind: "move", number: this.moves, move });
      this.#totalMoves += 1;

      if (this.solved && !this.#creditedAttempt) {
        this.#creditedAttempt = true;
        this.#puzzlesCompleted += 1;
        this.#levelsCleared.add(this.#difficulty);
      }
      return { kind: "move", move, solved: this.solved };
    }

    #reject(error) {
      this.#audit.push({ kind: "error", error });
      return { kind: "error", error };
    }

    undo() {
      if (!this.isActive() || this.moves === 0) return null;

      const last = this.#history[this.moves - 1];
      // A successful last move guarantees this exact inverse is legal.
      const { move, error } = transfer(this.#pegs, last.to, last.from);
      if (error) throw new Error("Move history disagrees with the board");

      this.#history.pop();
      this.#selected = null;
      this.#audit.push({ kind: "undo", move });
      return move;
    }

    hint() {
      if (!this.isActive() || this.solved) return null;
      const hint = findOptimalHint(this.board);
      this.#selected = null;
      this.#hintsUsed += 1;
      return hint;
    }

    summary() {
      return {
        puzzlesCompleted: this.#puzzlesCompleted,
        levelsCleared: [...this.#levelsCleared].sort((a, b) => a - b),
        totalMoves: this.#totalMoves,
        hintsUsed: this.#hintsUsed,
      };
    }
  }

  class Walkthrough {
    #challenge;
    #frames;
    #index = 0;
    #steps;

    constructor(challenge) {
      this.#challenge = challenge;
      const pegs = initialPegs(challenge.difficulty);
      this.#steps = buildSolution(challenge.difficulty);
      this.#frames = [snapshot(pegs)];
      for (const { from, to } of this.#steps) {
        transfer(pegs, from, to);
        this.#frames.push(snapshot(pegs));
      }
    }

    get index() {
      return this.#index;
    }

    get steps() {
      return this.#steps;
    }

    get board() {
      return this.#frames[this.#index];
    }

    get atEnd() {
      return this.#index === this.#steps.length;
    }

    step(direction) {
      if (!this.#challenge.isActive() || (direction !== -1 && direction !== 1)) return null;

      const next = this.#index + direction;
      if (next < 0 || next > this.#steps.length) return null;

      const movedDisk = this.#steps[Math.min(this.#index, next)].disk;
      this.#index = next;
      return movedDisk;
    }
  }

  return {
    PEG_NAMES, LEVELS, DURATION_MS, Stack, Challenge, Walkthrough,
    minimumMoves, buildSolution, findOptimalHint,
  };
})();

if (typeof module === "object" && module.exports) {
  module.exports = Hanoi;
}
