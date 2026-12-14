// Coordinates are normalized to the original 500×500 PINORA illustration.
export function createCatRig(image, canvas) {
  const size = 280
  const context = canvas.getContext('2d')
  if (!context) return null
  const source = document.createElement('canvas')
  source.width = source.height = size
  const buffer = source.getContext('2d', { willReadFrequently: true })
  if (!buffer) return null
  buffer.drawImage(image, 0, 0, size, size)
  const original = buffer.getImageData(0, 0, size, size).data
  canvas.width = canvas.height = size
  const frame = context.createImageData(size, size)
  const weights = new Float32Array(size * size * 4)
  const influence = (x, y, cx, cy, rx, ry) => {
    const radius = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
    return Math.max(0, 1 - radius) ** 2
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      weights[i] = influence(x / size, y / size, 0.53, 0.26, 0.46, 0.42)
      weights[i + 1] = influence(x / size, y / size, 0.90, 0.69, 0.23, 0.24)
      weights[i + 2] = influence(x / size, y / size, 0.36, 0.91, 0.14, 0.20)
      weights[i + 3] = influence(x / size, y / size, 0.51, 0.92, 0.14, 0.21)
    }
  }

  return function draw(progress) {
    const envelope = Math.sin(progress * Math.PI)
    const head = Math.sin(progress * Math.PI * 4) * envelope
    const tail = Math.sin(progress * Math.PI * 6) * envelope
    const step = Math.sin(progress * Math.PI * 8) * envelope
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4
        const h = weights[i], t = weights[i + 1], l = weights[i + 2], r = weights[i + 3]
        const sx = x - head * h * (y / size - 0.43) * 48 - tail * t * 9
        const sy = y - head * h * (x / size - 0.50) * 45 + tail * t * 12
          + Math.max(0, step) ** 2 * l * 10 + Math.max(0, -step) ** 2 * r * 10
        const x0 = Math.floor(sx), y0 = Math.floor(sy)
        const fx = sx - x0, fy = sy - y0
        let alpha = 0, red = 0, green = 0, blue = 0
        for (let dy = 0; dy <= 1; dy++) {
          for (let dx = 0; dx <= 1; dx++) {
            const px = x0 + dx, py = y0 + dy
            if (px < 0 || px >= size || py < 0 || py >= size) continue
            const offset = (py * size + px) * 4
            const contribution = (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy) * original[offset + 3]
            alpha += contribution
            red += original[offset] * contribution
            green += original[offset + 1] * contribution
            blue += original[offset + 2] * contribution
          }
        }
        frame.data[i] = alpha ? red / alpha : 0
        frame.data[i + 1] = alpha ? green / alpha : 0
        frame.data[i + 2] = alpha ? blue / alpha : 0
        frame.data[i + 3] = alpha
      }
    }
    context.putImageData(frame, 0, 0)
  }
}
