// Compact self-contained QR Code (Byte mode, ECC-L) SVG renderer with zero external dependencies.

const GF_EXP = new Uint8Array(512)
const GF_LOG = new Uint8Array(256)
{
  let x = 1
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x
    GF_LOG[x] = i
    x <<= 1
    if (x & 0x100) x ^= 0x11d
  }
  for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255]!
}

function gfMul (a: number, b: number): number {
  if (a === 0 || b === 0) return 0
  return GF_EXP[GF_LOG[a]! + GF_LOG[b]!]!
}

function rsGeneratorPoly (ecCount: number): number[] {
  let poly = [1]
  for (let i = 0; i < ecCount; i += 1) {
    const next = new Array<number>(poly.length + 1).fill(0)
    const factor = GF_EXP[i]!
    for (let j = 0; j < poly.length; j += 1) {
      next[j]! ^= poly[j]!
      next[j + 1]! ^= gfMul(poly[j]!, factor)
    }
    poly = next
  }
  return poly
}

function rsRemainder (data: number[], ecCount: number): number[] {
  const gen = rsGeneratorPoly(ecCount)
  const buf = [...data, ...new Array<number>(ecCount).fill(0)]
  for (let i = 0; i < data.length; i += 1) {
    const coef = buf[i]!
    if (coef === 0) continue
    for (let j = 0; j < gen.length; j += 1) {
      buf[i + j]! ^= gfMul(gen[j]!, coef)
    }
  }
  return buf.slice(data.length)
}

// Version 1..6 ECC-L capacity (totalCodewords, ecPerBlock, dataCodewords, alignPos)
const VERSIONS: Array<{ ver: number; size: number; total: number; ec: number; data: number; align: number[] }> = [
  { ver: 1, size: 21, total: 26, ec: 7, data: 19, align: [] },
  { ver: 2, size: 25, total: 44, ec: 10, data: 34, align: [6, 18] },
  { ver: 3, size: 29, total: 70, ec: 15, data: 55, align: [6, 22] },
  { ver: 4, size: 33, total: 100, ec: 20, data: 80, align: [6, 26] },
  { ver: 5, size: 37, total: 134, ec: 26, data: 108, align: [6, 30] },
  { ver: 6, size: 41, total: 172, ec: 18, data: 136, align: [6, 34] }, // note: ver 6 ECC-L has 2 blocks of (68 data, 18 ec)
]

export function encodeQrMatrix (text: string): boolean[][] | undefined {
  const bytes = new TextEncoder().encode(text)
  const spec = VERSIONS.find(v => bytes.length + 2 <= v.data)
  if (!spec) return undefined

  const bits: number[] = []
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) bits.push((val >>> i) & 1)
  }
  pushBits(0b0100, 4) // Byte mode
  pushBits(bytes.length, 8)
  for (const b of bytes) pushBits(b, 8)
  pushBits(0, Math.min(4, spec.data * 8 - bits.length))
  while (bits.length % 8 !== 0) bits.push(0)

  const dataWords: number[] = []
  for (let i = 0; i < bits.length; i += 8) {
    let w = 0
    for (let j = 0; j < 8; j += 1) w = (w << 1) | (bits[i + j] ?? 0)
    dataWords.push(w)
  }
  const padBytes = [0xec, 0x11]
  for (let i = 0; dataWords.length < spec.data; i += 1) {
    dataWords.push(padBytes[i % 2]!)
  }

  let codewords: number[]
  if (spec.ver === 6) {
    const b1 = dataWords.slice(0, 68)
    const b2 = dataWords.slice(68, 136)
    const ec1 = rsRemainder(b1, 18)
    const ec2 = rsRemainder(b2, 18)
    codewords = []
    for (let i = 0; i < 68; i += 1) {
      codewords.push(b1[i]!, b2[i]!)
    }
    for (let i = 0; i < 18; i += 1) {
      codewords.push(ec1[i]!, ec2[i]!)
    }
  } else {
    codewords = [...dataWords, ...rsRemainder(dataWords, spec.ec)]
  }

  const n = spec.size
  const mat: Array<Array<boolean | null>> = Array.from({ length: n }, () => Array<boolean | null>(n).fill(null))
  const reserved: boolean[][] = Array.from({ length: n }, () => Array<boolean>(n).fill(false))

  const placeFinder = (r0: number, c0: number) => {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const rr = r0 + r
        const cc = c0 + c
        if (rr < 0 || rr >= n || cc < 0 || cc >= n) continue
        const inBox = r >= 0 && r <= 6 && c >= 0 && c <= 6
        const dark = inBox && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4))
        mat[rr]![cc] = dark
        reserved[rr]![cc] = true
      }
    }
  }
  placeFinder(0, 0)
  placeFinder(0, n - 7)
  placeFinder(n - 7, 0)

  for (let i = 8; i < n - 8; i += 1) {
    mat[6]![i] = i % 2 === 0
    reserved[6]![i] = true
    mat[i]![6] = i % 2 === 0
    reserved[i]![6] = true
  }
  mat[n - 8]![8] = true
  reserved[n - 8]![8] = true

  if (spec.align.length >= 2) {
    const r0 = spec.align[1]!
    const c0 = spec.align[1]!
    for (let r = -2; r <= 2; r += 1) {
      for (let c = -2; c <= 2; c += 1) {
        mat[r0 + r]![c0 + c] = Math.max(Math.abs(r), Math.abs(c)) !== 1
        reserved[r0 + r]![c0 + c] = true
      }
    }
  }

  // Reserve format info cells
  for (let i = 0; i < 9; i += 1) {
    if (i !== 6) {
      reserved[8]![i] = true
      reserved[i]![8] = true
    }
  }
  for (let i = 0; i < 8; i += 1) {
    reserved[8]![n - 1 - i] = true
    reserved[n - 1 - i]![8] = true
  }

  // Place data bits (mask 0: (r + c) % 2 === 0)
  let bitIdx = 0
  const totalBits = codewords.length * 8
  let up = true
  for (let col = n - 1; col > 0; col -= 2) {
    if (col === 6) col -= 1
    for (let step = 0; step < n; step += 1) {
      const r = up ? n - 1 - step : step
      for (const c of [col, col - 1]) {
        if (reserved[r]![c]) continue
        let bit = false
        if (bitIdx < totalBits) {
          const byte = codewords[bitIdx >>> 3]!
          bit = ((byte >>> (7 - (bitIdx & 7))) & 1) === 1
          bitIdx += 1
        }
        mat[r]![c] = ((r + c) % 2 === 0) ? !bit : bit
      }
    }
    up = !up
  }

  // Format info for ECC-L (01), mask 0 (000) -> 0b111011111000100 (bit 14 = MSB, bit 0 = LSB)
  const fmt = 0b111011111000100
  for (let i = 0; i < 15; i += 1) {
    const bit = ((fmt >>> i) & 1) === 1
    // Copy 1: top-left L-shape (row 8 left-to-right, then col 8 bottom-to-top)
    if (i >= 9) mat[8]![14 - i] = bit
    else if (i === 8) mat[8]![7] = bit
    else if (i === 7) mat[8]![8] = bit
    else if (i === 6) mat[7]![8] = bit
    else mat[i]![8] = bit

    // Copy 2: bottom-left vertical (col 8) + top-right horizontal (row 8)
    if (i >= 8) mat[n - 1 - (14 - i)]![8] = bit
    else mat[8]![n - 1 - i] = bit
  }

  return mat.map(row => row.map(v => Boolean(v)))
}

export function QrSvg ({ value, size = 180 }: { readonly value: string; readonly size?: number }) {
  const matrix = encodeQrMatrix(value)
  if (!matrix) {
    return (
      <div className="yunQrFallback" style={{ width: size, height: size }}>
        <span>请使用下方链接打开授权</span>
      </div>
    )
  }
  const n = matrix.length
  const rects: Array<{ x: number; y: number }> = []
  for (let r = 0; r < n; r += 1) {
    for (let c = 0; c < n; c += 1) {
      if (matrix[r]![c]) rects.push({ x: c, y: r })
    }
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox={`-2 -2 ${n + 4} ${n + 4}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label="授权二维码"
      style={{ background: '#ffffff', borderRadius: 8, display: 'block' }}
    >
      {rects.map((pt, idx) => (
        <rect key={idx} x={pt.x} y={pt.y} width={1} height={1} fill="#111111" />
      ))}
    </svg>
  )
}
