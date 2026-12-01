export const BOARD_SIZE = 6;
export const TURN_LIMIT = 12;

type Offset = readonly [row: number, column: number];
type Shape = { name: string; cells: readonly Offset[] };
export const SHAPES: readonly Shape[] = [
  { name: 'Ô đơn', cells: [[0, 0]] },
  { name: 'Hai ô ngang', cells: [[0, 0], [0, 1]] },
  { name: 'Hai ô dọc', cells: [[0, 0], [1, 0]] },
  { name: 'Ba ô ngang', cells: [[0, 0], [0, 1], [0, 2]] },
  { name: 'Ba ô dọc', cells: [[0, 0], [1, 0], [2, 0]] },
  { name: 'Góc chữ L', cells: [[0, 0], [1, 0], [1, 1]] },
  { name: 'Khối vuông', cells: [[0, 0], [0, 1], [1, 0], [1, 1]] },
];

type Tray = (number | null)[];
export type Puzzle = {
  board: number[][];
  tray: Tray;
  moves: number;
  lines: number;
  score: number;
};

function deal(random: () => number): Tray {
  const available = SHAPES.map((_, index) => index);
  return Array.from({ length: 3 }, () => available.splice(Math.floor(random() * available.length), 1)[0]);
}

export function newPuzzle(random = Math.random): Puzzle {
  return {
    board: Array.from({ length: BOARD_SIZE }, () => Array<number>(BOARD_SIZE).fill(0)),
    tray: deal(random), moves: 0, lines: 0, score: 0,
  };
}

export function canPlace(board: Puzzle['board'], shape: Shape, row: number, column: number): boolean {
  return shape.cells.every(([dr, dc]) => board[row + dr]?.[column + dc] === 0);
}

export function puzzleStatus(puzzle: Puzzle): 'playing' | 'complete' | 'blocked' {
  if (puzzle.moves >= TURN_LIMIT) return 'complete';
  const hasMove = puzzle.tray.some(shape => shape !== null && puzzle.board.some((row, y) =>
    row.some((_, x) => canPlace(puzzle.board, SHAPES[shape], y, x))));
  return hasMove ? 'playing' : 'blocked';
}

export function placePiece(puzzle: Puzzle, slot: number, row: number, column: number, random = Math.random): Puzzle {
  const id = puzzle.tray[slot];
  if (puzzle.moves >= TURN_LIMIT || id == null) return puzzle;
  const shape = SHAPES[id];
  if (!canPlace(puzzle.board, shape, row, column)) return puzzle;

  const board = puzzle.board.map(line => line.slice());
  for (const [dr, dc] of shape.cells) board[row + dr][column + dc] = slot + 1;
  const rows = board.map(line => line.every(Boolean));
  const columns = board[0].map((_, x) => board.every(line => !!line[x]));
  const cleared = rows.filter(Boolean).length + columns.filter(Boolean).length;
  const moves = puzzle.moves + 1;
  const tray = puzzle.tray.map((piece, index) => index === slot ? null : piece);

  return {
    board: board.map((line, y) => line.map((value, x) => rows[y] || columns[x] ? 0 : value)),
    tray: tray.every(piece => piece === null) && moves < TURN_LIMIT ? deal(random) : tray,
    moves,
    lines: puzzle.lines + cleared,
    score: puzzle.score + shape.cells.length + 10 * cleared,
  };
}
