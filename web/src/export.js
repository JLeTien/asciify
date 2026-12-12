// Renders a whole video through an ASCII renderer and encodes the result as MP4 (WebCodecs H.264) or GIF.
import { Muxer, ArrayBufferTarget } from 'mp4-muxer'
import { GIFEncoder, quantize, applyPalette } from 'gifenc'

export const canEncodeMp4 = () => typeof VideoEncoder !== 'undefined'

const nextTick = () => new Promise((resolve) => setTimeout(resolve, 0))

// Seeks the video to each frame time in turn and hands back the rendered ASCII canvas.
async function* asciiFrames(video, renderer, fps, signal) {
    const total = Math.max(1, Math.floor(video.duration * fps))
    video.pause()
    for (let i = 0; i < total; i++) {
        if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
        await new Promise((resolve) => {
            video.addEventListener('seeked', resolve, { once: true })
            video.currentTime = Math.min(i / fps, video.duration - 0.001)
        })
        yield { canvas: renderer.render(video, video.videoWidth, video.videoHeight), index: i, total }
    }
}

// Copies a frame into a smaller canvas when it is bigger than `maxSide`, keeping both sides even.
function fitter(maxSide) {
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    return (source) => {
        const scale = Math.min(1, maxSide / Math.max(source.width, source.height))
        const w = Math.round(source.width * scale) & ~1
        const h = Math.round(source.height * scale) & ~1
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w
            canvas.height = h
        }
        ctx.drawImage(source, 0, 0, w, h)
        return { canvas, ctx, w, h }
    }
}

// MP4: H.264 through the browser's own encoder, packaged by mp4-muxer.
export async function exportMp4(video, renderer, { fps = 30, onProgress, signal } = {}) {
    if (!canEncodeMp4()) throw new Error('This browser can’t encode MP4. Try Chrome, Edge or Safari, or export a GIF.')
    const fit = fitter(1920)
    let muxer, encoder, target, failure

    for await (const { canvas, index, total } of asciiFrames(video, renderer, fps, signal)) {
        const { canvas: frameCanvas, w, h } = fit(canvas)
        if (!encoder) {
            const bitrate = Math.round(w * h * fps * 0.12)
            const codecs = ['avc1.640034', 'avc1.4d0034', 'avc1.42003e']
            let config
            for (const codec of codecs) {
                const candidate = { codec, width: w, height: h, bitrate, framerate: fps }
                if ((await VideoEncoder.isConfigSupported(candidate)).supported) { config = candidate; break }
            }
            if (!config) throw new Error(`This browser can’t encode a ${w}×${h} MP4. Try fewer columns, or export a GIF.`)
            target = new ArrayBufferTarget()
            muxer = new Muxer({ target, video: { codec: 'avc', width: w, height: h }, fastStart: 'in-memory' })
            encoder = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { failure = e } })
            encoder.configure(config)
        }
        if (failure) throw failure
        const frame = new VideoFrame(frameCanvas, { timestamp: Math.round((index * 1e6) / fps), duration: Math.round(1e6 / fps) })
        encoder.encode(frame, { keyFrame: index % (fps * 2) === 0 })
        frame.close()
        while (encoder.encodeQueueSize > 6) await nextTick()
        onProgress?.((index + 1) / total)
    }
    await encoder.flush()
    if (failure) throw failure
    muxer.finalize()
    return new Blob([target.buffer], { type: 'video/mp4' })
}

// GIF: each frame gets its own 256-colour palette; frames are scaled to `width` to keep files manageable.
export async function exportGif(video, renderer, { fps = 12, width = 640, onProgress, signal } = {}) {
    const fit = fitter(width)
    const gif = GIFEncoder()
    for await (const { canvas, index, total } of asciiFrames(video, renderer, fps, signal)) {
        const { ctx, w, h } = fit(canvas)
        const { data } = ctx.getImageData(0, 0, w, h)
        const palette = quantize(data, 256, { format: 'rgb444' })
        gif.writeFrame(applyPalette(data, palette, 'rgb444'), w, h, { palette, delay: Math.round(1000 / fps) })
        onProgress?.((index + 1) / total)
        await nextTick()
    }
    gif.finish()
    return new Blob([gif.bytes()], { type: 'image/gif' })
}
