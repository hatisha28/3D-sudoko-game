const boardEl = document.querySelector("#board");
const keypadEl = document.querySelector("#keypad");
const difficultyEl = document.querySelector("#difficulty");
const newGameBtn = document.querySelector("#newGame");
const mistakesEl = document.querySelector("#mistakes");
const filledEl = document.querySelector("#filled");
const timerEl = document.querySelector("#timer");
const messageEl = document.querySelector("#message");
const notesModeEl = document.querySelector("#notesMode");
const autoCheckEl = document.querySelector("#autoCheck");
const hintBtn = document.querySelector("#hint");
const eraseBtn = document.querySelector("#erase");
const checkBtn = document.querySelector("#check");
const solveBtn = document.querySelector("#solve");

const blanksByDifficulty = {
  easy: 36,
  medium: 46,
  hard: 54,
  expert: 60,
};

let solution = [];
let puzzle = [];
let current = [];
let givens = new Set();
let notes = Array.from({ length: 81 }, () => new Set());
let selected = null;
let mistakes = 0;
let startedAt = Date.now();
let timerId = null;

function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function isAllowed(grid, row, col, value) {
  for (let i = 0; i < 9; i += 1) {
    if (grid[row * 9 + i] === value || grid[i * 9 + col] === value) return false;
  }

  const boxRow = Math.floor(row / 3) * 3;
  const boxCol = Math.floor(col / 3) * 3;
  for (let r = boxRow; r < boxRow + 3; r += 1) {
    for (let c = boxCol; c < boxCol + 3; c += 1) {
      if (grid[r * 9 + c] === value) return false;
    }
  }

  return true;
}

function fillGrid(grid, index = 0) {
  if (index === 81) return true;
  if (grid[index] !== 0) return fillGrid(grid, index + 1);

  const row = Math.floor(index / 9);
  const col = index % 9;
  for (const value of shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9])) {
    if (isAllowed(grid, row, col, value)) {
      grid[index] = value;
      if (fillGrid(grid, index + 1)) return true;
      grid[index] = 0;
    }
  }

  return false;
}

function countSolutions(grid, limit = 2) {
  const empty = grid.findIndex((value) => value === 0);
  if (empty === -1) return 1;

  let count = 0;
  const row = Math.floor(empty / 9);
  const col = empty % 9;
  for (let value = 1; value <= 9; value += 1) {
    if (isAllowed(grid, row, col, value)) {
      grid[empty] = value;
      count += countSolutions(grid, limit);
      grid[empty] = 0;
      if (count >= limit) return count;
    }
  }

  return count;
}

function generatePuzzle(difficulty) {
  const grid = Array(81).fill(0);
  fillGrid(grid);
  const puzzleGrid = [...grid];
  const targetBlanks = blanksByDifficulty[difficulty] ?? blanksByDifficulty.medium;
  let blanks = 0;

  for (const index of shuffle([...Array(81).keys()])) {
    if (blanks >= targetBlanks) break;
    const saved = puzzleGrid[index];
    puzzleGrid[index] = 0;

    if (countSolutions([...puzzleGrid]) === 1) {
      blanks += 1;
    } else {
      puzzleGrid[index] = saved;
    }
  }

  return { puzzleGrid, solutionGrid: grid };
}

function renderBoard() {
  boardEl.innerHTML = "";
  current.forEach((value, index) => {
    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "cell";
    cell.setAttribute("role", "gridcell");
    cell.setAttribute("aria-label", `Row ${Math.floor(index / 9) + 1}, column ${(index % 9) + 1}`);
    cell.dataset.index = index;
    cell.addEventListener("click", () => selectCell(index));
    boardEl.append(cell);
  });
  paintBoard();
}

function paintBoard() {
  const selectedValue = selected === null ? 0 : current[selected];
  [...boardEl.children].forEach((cell, index) => {
    const value = current[index];
    cell.className = "cell";
    cell.innerHTML = "";

    if (givens.has(index)) cell.classList.add("given");
    if (selected === index) cell.classList.add("selected");
    if (selected !== null && isPeer(selected, index)) cell.classList.add("peer");
    if (selectedValue && value === selectedValue) cell.classList.add("same");
    if (value && value !== solution[index]) cell.classList.add("wrong");

    if (value) {
      cell.textContent = value;
    } else if (notes[index].size) {
      const notesGrid = document.createElement("span");
      notesGrid.className = "notes";
      for (let n = 1; n <= 9; n += 1) {
        const note = document.createElement("span");
        note.textContent = notes[index].has(n) ? n : "";
        notesGrid.append(note);
      }
      cell.append(notesGrid);
    }
  });

  updateStats();
  updateKeypad();
}

function isPeer(a, b) {
  if (a === b) return false;
  const ar = Math.floor(a / 9);
  const ac = a % 9;
  const br = Math.floor(b / 9);
  const bc = b % 9;
  return ar === br || ac === bc || (Math.floor(ar / 3) === Math.floor(br / 3) && Math.floor(ac / 3) === Math.floor(bc / 3));
}

function selectCell(index) {
  selected = index;
  messageEl.textContent = givens.has(index) ? "That number is part of the puzzle." : "Enter a number or add notes.";
  paintBoard();
}

function placeNumber(value) {
  if (selected === null) {
    messageEl.textContent = "Select a cell first.";
    return;
  }
  if (givens.has(selected)) {
    messageEl.textContent = "Puzzle numbers cannot be changed.";
    return;
  }

  if (notesModeEl.checked) {
    if (current[selected]) return;
    if (notes[selected].has(value)) notes[selected].delete(value);
    else notes[selected].add(value);
    messageEl.textContent = "Note updated.";
    paintBoard();
    return;
  }

  current[selected] = value;
  notes[selected].clear();

  if (autoCheckEl.checked && value !== solution[selected]) {
    mistakes += 1;
    messageEl.textContent = "That number does not fit.";
  } else {
    clearNumberFromPeers(selected, value);
    messageEl.textContent = "Nice placement.";
  }

  paintBoard();
  maybeWin();
}

function clearNumberFromPeers(index, value) {
  notes.forEach((set, noteIndex) => {
    if (isPeer(index, noteIndex)) set.delete(value);
  });
}

function eraseSelected() {
  if (selected === null || givens.has(selected)) return;
  current[selected] = 0;
  notes[selected].clear();
  messageEl.textContent = "Cell cleared.";
  paintBoard();
}

function giveHint() {
  const choices = current
    .map((value, index) => ({ value, index }))
    .filter((cell) => !cell.value && !givens.has(cell.index));

  if (!choices.length) return;
  const { index } = choices[Math.floor(Math.random() * choices.length)];
  current[index] = solution[index];
  notes[index].clear();
  selected = index;
  paintBoard();
  boardEl.children[index].classList.add("hint");
  messageEl.textContent = "Hint placed.";
  maybeWin();
}

function checkPuzzle() {
  const wrong = current.some((value, index) => value !== 0 && value !== solution[index]);
  const empty = current.some((value) => value === 0);
  if (wrong) messageEl.textContent = "Some entries need another look.";
  else if (empty) messageEl.textContent = "Everything filled so far is correct.";
  else messageEl.textContent = "Solved.";
  paintBoard();
}

function solvePuzzle() {
  current = [...solution];
  notes = Array.from({ length: 81 }, () => new Set());
  selected = null;
  messageEl.textContent = "Solution revealed.";
  stopTimer();
  paintBoard();
}

function maybeWin() {
  if (current.every((value, index) => value === solution[index])) {
    messageEl.textContent = "Puzzle solved.";
    stopTimer();
  }
}

function updateStats() {
  mistakesEl.textContent = mistakes;
  filledEl.textContent = `${current.filter(Boolean).length}/81`;
}

function updateKeypad() {
  const counts = Array(10).fill(0);
  current.forEach((value) => {
    if (value) counts[value] += 1;
  });

  [...keypadEl.children].forEach((button) => {
    const value = Number(button.dataset.value);
    button.classList.toggle("used-up", counts[value] >= 9);
  });
}

function tickTimer() {
  const elapsed = Math.floor((Date.now() - startedAt) / 1000);
  const minutes = String(Math.floor(elapsed / 60)).padStart(2, "0");
  const seconds = String(elapsed % 60).padStart(2, "0");
  timerEl.textContent = `${minutes}:${seconds}`;
}

function startTimer() {
  stopTimer();
  startedAt = Date.now();
  tickTimer();
  timerId = setInterval(tickTimer, 1000);
}

function stopTimer() {
  if (timerId) clearInterval(timerId);
  timerId = null;
}

function newGame() {
  const generated = generatePuzzle(difficultyEl.value);
  solution = generated.solutionGrid;
  puzzle = generated.puzzleGrid;
  current = [...puzzle];
  givens = new Set(puzzle.map((value, index) => (value ? index : null)).filter((index) => index !== null));
  notes = Array.from({ length: 81 }, () => new Set());
  selected = null;
  mistakes = 0;
  messageEl.textContent = "Fresh puzzle generated.";
  renderBoard();
  startTimer();
}

function buildKeypad() {
  keypadEl.innerHTML = "";
  for (let value = 1; value <= 9; value += 1) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = value;
    button.dataset.value = value;
    button.addEventListener("click", () => placeNumber(value));
    keypadEl.append(button);
  }
}

document.addEventListener("keydown", (event) => {
  if (event.key >= "1" && event.key <= "9") placeNumber(Number(event.key));
  if (event.key === "Backspace" || event.key === "Delete" || event.key === "0") eraseSelected();
  if (event.key.toLowerCase() === "n") notesModeEl.checked = !notesModeEl.checked;
});

newGameBtn.addEventListener("click", newGame);
difficultyEl.addEventListener("change", newGame);
hintBtn.addEventListener("click", giveHint);
eraseBtn.addEventListener("click", eraseSelected);
checkBtn.addEventListener("click", checkPuzzle);
solveBtn.addEventListener("click", solvePuzzle);

buildKeypad();
newGame();
