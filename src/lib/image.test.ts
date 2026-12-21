import { describe, expect, it } from 'vitest'
import { fitLogo, LOGO_DPI, LOGO_PX, pickLogoFormat } from './image'
import { LOGO_MAX } from './print/geometry'

describe('logo size', () => {
  it('is the printed logo box at 600 dpi', () => {
    expect(LOGO_DPI).toBe(600)
    expect(LOGO_PX).toEqual({ width: 945, height: 236 })
    // Never less than the print needs: the box in inches times the resolution.
    expect(LOGO_PX.width).toBeGreaterThanOrEqual(Math.floor((LOGO_MAX.width / 25.4) * LOGO_DPI))
    expect(LOGO_PX.height).toBeGreaterThanOrEqual(Math.floor((LOGO_MAX.height / 25.4) * LOGO_DPI))
  })
  it('scales large logos down to fit the box, keeping their shape', () => {
    expect(fitLogo(3000, 1000)).toEqual({ width: 708, height: 236 }) // height limits
    expect(fitLogo(4000, 300)).toEqual({ width: 945, height: 71 }) // width limits (was unlimited)
    expect(fitLogo(500, 500)).toEqual({ width: 236, height: 236 })
  })
  it('never scales a raster logo up', () => {
    expect(fitLogo(180, 77)).toEqual({ width: 180, height: 77 })
  })
  it('scales an SVG up to fill the box when drawn for the PDF', () => {
    expect(fitLogo(200, 50, true)).toEqual({ width: 944, height: 236 })
  })
  it('keeps at least 1 px on each side for extreme shapes', () => {
    expect(fitLogo(100000, 10)).toEqual({ width: 945, height: 1 })
  })
})

describe('logo format', () => {
  const png = 'data:image/png;base64,' + 'A'.repeat(1000)
  it('keeps PNG for flat logos, where JPEG is not much smaller', () => {
    expect(pickLogoFormat(png, 'data:image/jpeg;base64,' + 'A'.repeat(700), true)).toBe(png)
  })
  it('uses JPEG for photos and gradients, where it is much smaller', () => {
    const jpeg = 'data:image/jpeg;base64,' + 'A'.repeat(100)
    expect(pickLogoFormat(png, jpeg, true)).toBe(jpeg)
  })
  it('keeps PNG for transparent logos (JPEG has no transparency)', () => {
    expect(pickLogoFormat(png, 'data:image/jpeg;base64,AA', false)).toBe(png)
    expect(pickLogoFormat(png, null, false)).toBe(png)
  })
})
