// The browser version of asciify.py: the same character ramp, brightness mapping, lift and glow,
// drawn straight into a canvas so it can run live and be encoded to video.

export const DEFAULT_CHARS = ' .:-=+*#%@&'
const FONT_STACK = 'Menlo, "DejaVu Sans Mono", Consolas, "Courier New", monospace'

// Draws every character once into a cell-sized alpha mask, so frames can be built by stamping these.
// Cells are as wide as the widest character and `lineHeight` times the font size tall.
function makeGlyphs(chars, fontSize, lineHeight) {
    const probe = document.createElement('canvas').getContext('2d')
    probe.font = `bold ${fontSize}px ${FONT_STACK}`
    const cellW = Math.max(1, Math.round(Math.max(...[...chars].map((c) => probe.measureText(c).width))))
    const cellH = Math.max(1, Math.round(fontSize * lineHeight))

    const canvas = document.createElement('canvas')
    canvas.width = cellW
    canvas.height = cellH
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    const masks = [...chars].map((char) => {
        ctx.clearRect(0, 0, cellW, cellH)
        ctx.font = probe.font
        ctx.fillStyle = '#fff'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(char, cellW / 2, cellH / 2)
        const { data } = ctx.getImageData(0, 0, cellW, cellH)
        const mask = new Float32Array(cellW * cellH)
        for (let i = 0; i < mask.length; i++) mask[i] = data[i * 4 + 3] / 255
        return mask
    })
    return { masks, cellW, cellH }
}

// Builds a renderer for one set of options. `render(source, width, height)` turns a video frame
// (or any image) into an ASCII frame on `canvas`, with the original beside it when `split` is on.
export function createRenderer({ chars = DEFAULT_CHARS, columns = 75, fontSize = 16, lineHeight = 0.85, lift = 0.55, glow = 1.15, split = false } = {}) {
    const ramp = [...chars]
    const { masks, cellW, cellH } = makeGlyphs(ramp, fontSize, lineHeight)
    const small = document.createElement('canvas')
    const smallCtx = small.getContext('2d', { willReadFrequently: true })
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    const curve = lift !== 1 || glow !== 1

    function render(source, srcW, srcH) {
        // pixelate: one pixel per character, keeping the frame's proportions once drawn in cells
        const rows = Math.max(1, Math.round((srcH / srcW) * columns * (cellW / cellH)))
        small.width = columns
        small.height = rows
        smallCtx.imageSmoothingQuality = 'high'
        smallCtx.drawImage(source, 0, 0, columns, rows)
        const px = smallCtx.getImageData(0, 0, columns, rows).data

        const artW = columns * cellW
        const artH = rows * cellH
        const origW = split ? Math.round((srcW * artH) / srcH) : 0
        // H.264 needs even dimensions
        canvas.width = (origW + artW) & ~1
        canvas.height = artH & ~1

        const out = ctx.createImageData(artW, artH)
        const o = out.data
        for (let i = 3; i < o.length; i += 4) o[i] = 255           // opaque black background

        for (let row = 0; row < rows; row++) {
            for (let col = 0; col < columns; col++) {
                const p = (row * columns + col) * 4
                let r = px[p] / 255, g = px[p + 1] / 255, b = px[p + 2] / 255
                let brightness = 0.299 * r + 0.587 * g + 0.114 * b
                if (curve) {
                    brightness = Math.min(1, brightness ** lift * glow)
                    r = Math.min(1, r ** lift * glow)
                    g = Math.min(1, g ** lift * glow)
                    b = Math.min(1, b ** lift * glow)
                }
                const index = Math.min(Math.floor(ramp.length * brightness), ramp.length - 1)
                if (index === 0 && ramp[0] === ' ') continue
                const mask = masks[index]
                const R = r * 255, G = g * 255, B = b * 255
                for (let y = 0; y < cellH; y++) {
                    let q = ((row * cellH + y) * artW + col * cellW) * 4
                    const m = y * cellW
                    for (let x = 0; x < cellW; x++, q += 4) {
                        const a = mask[m + x]
                        if (a === 0) continue
                        o[q] = R * a
                        o[q + 1] = G * a
                        o[q + 2] = B * a
                    }
                }
            }
        }

        ctx.fillStyle = '#000'
        ctx.fillRect(0, 0, canvas.width, canvas.height)
        if (split) ctx.drawImage(source, 0, 0, origW, artH)
        ctx.putImageData(out, origW, 0)
        return canvas
    }

    return { render, canvas }
}
