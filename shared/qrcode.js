// Pure-JS Standards-Compliant QR Code Generator (ISO/IEC 18004, Byte mode, ECC Level L, Versions 1-10)
// Produces 100% scannable QR codes as SVG or boolean matrix without external dependencies.

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsCompute(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const res = new Uint8Array(data.length + ecCount);
  res.set(data);
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

// [version]: { totalCodewords, ecPerBlock, blocks: [[count, dataCodewords], ...] } (ECC Level L)
const VERSION_TABLE = {
  1:  { total: 26,  ec: 7,  blocks: [[1, 19]], align: [] },
  2:  { total: 44,  ec: 10, blocks: [[1, 34]], align: [6, 18] },
  3:  { total: 70,  ec: 15, blocks: [[1, 55]], align: [6, 22] },
  4:  { total: 100, ec: 20, blocks: [[1, 80]], align: [6, 26] },
  5:  { total: 134, ec: 26, blocks: [[1, 108]], align: [6, 30] },
  6:  { total: 172, ec: 18, blocks: [[2, 68]], align: [6, 34] },
  7:  { total: 196, ec: 20, blocks: [[2, 78]], align: [6, 22, 38] },
  8:  { total: 242, ec: 24, blocks: [[2, 97]], align: [6, 24, 42] },
  9:  { total: 292, ec: 30, blocks: [[2, 116]], align: [6, 26, 46] },
  10: { total: 346, ec: 18, blocks: [[2, 68], [2, 69]], align: [6, 28, 50] }
};

// Format info bits for ECC Level L (01) and masks 0..7 (pre-masked with 101010000010010)
const FORMAT_INFO_L = [
  0x77c4, 0x72f3, 0x7daa, 0x789d,
  0x662f, 0x6318, 0x6c41, 0x6976
];

// Version info bits for versions 7..10
const VERSION_INFO = {
  7:  0x07c94,
  8:  0x085bc,
  9:  0x09a99,
  10: 0x0a4d3
};

function encodeBytes(text) {
  return new TextEncoder().encode(text);
}

function chooseVersion(byteLen) {
  for (let v = 1; v <= 10; v++) {
    const info = VERSION_TABLE[v];
    const capacity = info.blocks.reduce((sum, [c, d]) => sum + c * d, 0);
    const charCountBits = v <= 9 ? 8 : 16;
    const neededBits = 4 + charCountBits + byteLen * 8;
    if (neededBits <= capacity * 8) return v;
  }
  return 10;
}

function buildCodewords(bytes, version) {
  const info = VERSION_TABLE[version];
  const totalData = info.blocks.reduce((sum, [c, d]) => sum + c * d, 0);
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  // Mode indicator: 0100 (Byte)
  pushBits(0b0100, 4);
  pushBits(bytes.length, version <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);

  // Terminator
  const maxBits = totalData * 8;
  const term = Math.min(4, maxBits - bits.length);
  pushBits(0, term);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    dataBytes.push(byte);
  }
  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (dataBytes.length < totalData) {
    dataBytes.push(padBytes[padIdx % 2]);
    padIdx++;
  }

  // Split into blocks & compute RS ECC
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (const [count, dc] of info.blocks) {
    for (let i = 0; i < count; i++) {
      const slice = Uint8Array.from(dataBytes.slice(offset, offset + dc));
      offset += dc;
      dataBlocks.push(slice);
      ecBlocks.push(rsCompute(slice, info.ec));
    }
  }

  // Interleave
  const finalBytes = [];
  const maxDataLen = Math.max(...dataBlocks.map((b) => b.length));
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of dataBlocks) {
      if (i < blk.length) finalBytes.push(blk[i]);
    }
  }
  for (let i = 0; i < info.ec; i++) {
    for (const ec of ecBlocks) finalBytes.push(ec[i]);
  }
  return finalBytes;
}

function createMatrix(version) {
  const size = version * 4 + 17;
  const grid = Array.from({ length: size }, () => new Int8Array(size)); // 0 empty, 1 dark, -1 light
  const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

  const setFunc = (r, c, dark) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    grid[r][c] = dark ? 1 : -1;
    isFunc[r][c] = 1;
  };

  // Finder patterns + separators
  const drawFinder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark =
          inOuter &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFunc(r, c, dark);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const align = VERSION_TABLE[version].align;
  for (const r of align) {
    for (const c of align) {
      if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFunc(r + dr, c + dc, dark);
        }
      }
    }
  }

  // Reserve format info & dark module
  for (let i = 0; i < 9; i++) {
    if (!isFunc[8][i]) setFunc(8, i, false);
    if (!isFunc[i][8]) setFunc(i, 8, false);
  }
  for (let i = size - 8; i < size; i++) {
    setFunc(8, i, false);
    setFunc(i, 8, false);
  }
  setFunc(size - 8, 8, true);

  // Version info for >= 7
  if (version >= 7) {
    const bits = VERSION_INFO[version];
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >> i) & 1) === 1;
      const r = Math.floor(i / 3);
      const c = size - 11 + (i % 3);
      setFunc(r, c, dark);
      setFunc(c, r, dark);
    }
  }

  return { size, grid, isFunc };
}

function placeData(grid, isFunc, codewords) {
  const size = grid.length;
  const bits = [];
  for (const b of codewords) {
    for (let i = 7; i >= 0; i--) bits.push((b >> i) & 1);
  }
  let bitIdx = 0;
  let upward = true;
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (let i = 0; i < size; i++) {
      const row = upward ? size - 1 - i : i;
      for (let dc = 0; dc < 2; dc++) {
        const c = col - dc;
        if (!isFunc[row][c]) {
          const bit = bitIdx < bits.length ? bits[bitIdx++] : 0;
          grid[row][c] = bit ? 1 : -1;
        }
      }
    }
    upward = !upward;
  }
}

const MASK_FNS = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0
];

function applyFormat(grid, mask) {
  const size = grid.length;
  const bits = FORMAT_INFO_L[mask];
  const getBit = (i) => ((bits >> i) & 1) === 1;
  // Around top-left
  for (let i = 0; i <= 5; i++) grid[8][i] = getBit(14 - i) ? 1 : -1;
  grid[8][7] = getBit(8) ? 1 : -1;
  grid[8][8] = getBit(7) ? 1 : -1;
  grid[7][8] = getBit(6) ? 1 : -1;
  for (let i = 9; i <= 14; i++) grid[14 - i][8] = getBit(14 - i) ? 1 : -1;
  // Bottom-left & top-right
  for (let i = 0; i < 7; i++) grid[size - 1 - i][8] = getBit(14 - i) ? 1 : -1;
  for (let i = 0; i < 8; i++) grid[8][size - 8 + i] = getBit(7 - i) ? 1 : -1;
}

function penaltyScore(grid) {
  const n = grid.length;
  let score = 0;
  // Rule 1: runs of 5+
  for (let r = 0; r < n; r++) {
    let run = 1;
    for (let c = 1; c < n; c++) {
      if (grid[r][c] === grid[r][c - 1]) {
        run++;
        if (run === 5) score += 3;
        else if (run > 5) score += 1;
      } else run = 1;
    }
  }
  for (let c = 0; c < n; c++) {
    let run = 1;
    for (let r = 1; r < n; r++) {
      if (grid[r][c] === grid[r - 1][c]) {
        run++;
        if (run === 5) score += 3;
        else if (run > 5) score += 1;
      } else run = 1;
    }
  }
  // Rule 2: 2x2 blocks
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const v = grid[r][c];
      if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) score += 3;
    }
  }
  return score;
}

export function generateQRMatrix(text) {
  const bytes = encodeBytes(String(text || ''));
  const version = chooseVersion(bytes.length);
  const codewords = buildCodewords(bytes, version);
  const { size, grid, isFunc } = createMatrix(version);
  placeData(grid, isFunc, codewords);

  let bestMask = 0;
  let bestScore = Infinity;
  let bestGrid = null;

  for (let m = 0; m < 8; m++) {
    const candidate = grid.map((row) => Int8Array.from(row));
    const fn = MASK_FNS[m];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!isFunc[r][c] && fn(r, c)) candidate[r][c] = -candidate[r][c];
      }
    }
    applyFormat(candidate, m);
    const s = penaltyScore(candidate);
    if (s < bestScore) {
      bestScore = s;
      bestMask = m;
      bestGrid = candidate;
    }
  }
  return bestGrid.map((row) => Array.from(row, (v) => v === 1));
}

export function generateQRSVG(text, { size = 220, fg = '#0f172a', bg = '#ffffff', quiet = 3 } = {}) {
  const matrix = generateQRMatrix(text);
  const n = matrix.length;
  const total = n + quiet * 2;
  let paths = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (matrix[r][c]) {
        paths += `M${c + quiet},${r + quiet}h1v1h-1z`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${size}" height="${size}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="${bg}"/><path d="${paths}" fill="${fg}"/></svg>`;
}
