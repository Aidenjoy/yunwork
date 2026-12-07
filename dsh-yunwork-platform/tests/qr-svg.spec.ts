import { describe, expect, it } from 'vitest'
import { encodeQrMatrix } from '../src/client/hub/qr-svg.js'

describe('encodeQrMatrix ISO 18004 format information', () => {
  it('writes both 15-bit format information copies matching 0b111011111000100 for a WeCom auth URL', () => {
    const wecomUrl = 'https://open.work.weixin.qq.com/wwopen/sso/qrConnect?appid=ww1234567890&agentid=1000002&redirect_uri=https%3A%2F%2Fexample.com%2Fcb'
    const matrix = encodeQrMatrix(wecomUrl)
    expect(matrix).not.toBeNull()
    const mat = matrix!
    const n = mat.length
    expect(n).toBeGreaterThanOrEqual(21)

    // Read back Copy 1 (top-left L-shape)
    let copy1 = 0
    for (let i = 14; i >= 0; i -= 1) {
      let bit = false
      if (i >= 9) bit = mat[8]![14 - i]!
      else if (i === 8) bit = mat[8]![7]!
      else if (i === 7) bit = mat[8]![8]!
      else if (i === 6) bit = mat[7]![8]!
      else bit = mat[i]![8]!
      copy1 = (copy1 << 1) | (bit ? 1 : 0)
    }

    // Read back Copy 2 (bottom-left vertical + top-right horizontal)
    let copy2 = 0
    for (let i = 14; i >= 0; i -= 1) {
      const bit = i >= 8 ? mat[n - 1 - (14 - i)]![8]! : mat[8]![n - 1 - i]!
      copy2 = (copy2 << 1) | (bit ? 1 : 0)
    }

    expect(copy1).toBe(0b111011111000100)
    expect(copy2).toBe(0b111011111000100)
  })
})
