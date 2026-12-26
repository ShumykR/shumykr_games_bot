/** Fills the area around a point, scanline by scanline. The tolerance swallows the soft edges of lines. */
const TOLERANCE = 64

export function floodFill(data: Uint8ClampedArray, width: number, height: number, x: number, y: number, rgb: [number, number, number]): void {
  if (x < 0 || y < 0 || x >= width || y >= height) return
  const start = (y * width + x) * 4
  const [r, g, b] = [data[start], data[start + 1], data[start + 2]]
  const seen = new Uint8Array(width * height)
  const open = (i: number) =>
    !seen[i] && Math.abs(data[i * 4] - r) <= TOLERANCE && Math.abs(data[i * 4 + 1] - g) <= TOLERANCE && Math.abs(data[i * 4 + 2] - b) <= TOLERANCE
  const stack = [y * width + x]
  while (stack.length) {
    let i = stack.pop()!
    if (!open(i)) continue
    const row = i - (i % width)
    while (i > row && open(i - 1)) i--
    let above = false
    let below = false
    for (; i < row + width && open(i); i++) {
      seen[i] = 1
      data.set(rgb, i * 4)
      data[i * 4 + 3] = 255
      // One seed for each run of open pixels above and below.
      const up = i >= width && open(i - width)
      if (up && !above) stack.push(i - width)
      above = up
      const down = i < width * (height - 1) && open(i + width)
      if (down && !below) stack.push(i + width)
      below = down
    }
  }
}
