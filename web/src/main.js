import { createRenderer } from './ascii.js'
import { exportMp4, exportGif, canEncodeMp4 } from './export.js'
import { terminalMenu } from './menu.js'

const $ = (id) => document.getElementById(id)

for (const id of ['charset', 'mp4-fps', 'gif-fps', 'gif-size']) terminalMenu($(id))
const video = $('video')
const preview = $('preview')
const previewCtx = preview.getContext('2d')
const backdrop = $('backdrop')
const backdropCtx = backdrop.getContext('2d')
const cropped = document.createElement('canvas')
const croppedCtx = cropped.getContext('2d')
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')

let renderer
let backdropRenderer
let fileName = 'video'
let playing = true
let format = 'mp4'
let rendering = null           // AbortController while an export runs
let resultUrl

// ---- settings ---------------------------------------------------------------------------

function settings() {
    const charset = $('charset').value
    return {
        columns: Number($('columns').value),
        lift: Number($('lift').value),
        glow: Number($('glow').value),
        chars: charset === 'custom' ? $('custom').value || ' @' : charset,
        split: $('split').getAttribute('aria-pressed') === 'true',
    }
}

function rebuild() {
    renderer = createRenderer(settings())
    rebuildBackdrop()
    for (const id of ['columns', 'lift', 'glow']) $(`${id}-out`).textContent = $(id).value
    $('custom-field').hidden = $('charset').value !== 'custom'
    if (video.paused) drawPreview()
}

for (const id of ['columns', 'lift', 'glow', 'charset', 'custom']) $(id).addEventListener('input', rebuild)

$('split').addEventListener('click', () => {
    const on = $('split').getAttribute('aria-pressed') !== 'true'
    $('split').setAttribute('aria-pressed', String(on))
    $('split').textContent = on ? '[x] on' : '[ ] off'
    rebuild()
})

for (const button of document.querySelectorAll('[data-format]')) {
    button.addEventListener('click', () => {
        format = button.dataset.format
        for (const b of document.querySelectorAll('[data-format]')) b.setAttribute('aria-checked', String(b === button))
        $('mp4-fps-field').hidden = format !== 'mp4'
        $('gif-fps-field').hidden = format !== 'gif'
        $('gif-size-field').hidden = format !== 'gif'
    })
}

// ---- loading a video --------------------------------------------------------------------

function load(src, name) {
    if (rendering) return
    fileName = name.replace(/\.[^.]+$/, '') || 'video'
    clearResult()
    $('meta').textContent = `loading ${name}…`
    video.src = src
    video.load()
    video.addEventListener('loadeddata', () => {
        $('meta').textContent = `${name} · ${video.videoWidth}×${video.videoHeight} · ${video.duration.toFixed(1)}s`
        rebuild()
        play()
    }, { once: true })
    video.addEventListener('error', () => showError('that file couldn’t be read as a video. try an mp4, mov or webm.'), { once: true })
}

function loadFile(file) {
    if (!file) return
    if (!file.type.startsWith('video/')) return showError('please choose a video file.')
    load(URL.createObjectURL(file), file.name)
}

$('open').addEventListener('click', () => $('file').click())
$('file').addEventListener('change', (e) => loadFile(e.target.files[0]))
$('example').addEventListener('click', () => load('/example.mp4', 'jellyfish.mp4'))

// drop a video anywhere on the window
const win = $('window')
let dragDepth = 0
win.addEventListener('dragenter', (e) => { e.preventDefault(); dragDepth++; win.classList.add('is-over') })
win.addEventListener('dragover', (e) => e.preventDefault())
win.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; win.classList.remove('is-over') } })
win.addEventListener('drop', (e) => {
    e.preventDefault()
    dragDepth = 0
    win.classList.remove('is-over')
    loadFile(e.dataTransfer.files[0])
})

// ---- ASCII backdrop ---------------------------------------------------------------------

// The page behind the window is the same video as ASCII, cropped to fill the screen, using the
// current look but sized to the viewport (about one character per 10px).
function rebuildBackdrop() {
    const look = settings()
    backdropRenderer = createRenderer({ ...look, split: false, columns: Math.ceil(innerWidth / 10) })
    drawBackdrop()
}

function drawBackdrop() {
    if (!backdropRenderer || !video.videoWidth) return
    // crop the video like `object-fit: cover` to the viewport's shape before converting it
    const aspect = innerWidth / innerHeight
    cropped.width = 480
    cropped.height = Math.round(480 / aspect)
    const scale = Math.max(cropped.width / video.videoWidth, cropped.height / video.videoHeight)
    const sw = cropped.width / scale, sh = cropped.height / scale
    croppedCtx.drawImage(video, (video.videoWidth - sw) / 2, (video.videoHeight - sh) / 2, sw, sh, 0, 0, cropped.width, cropped.height)
    const frame = backdropRenderer.render(cropped, cropped.width, cropped.height)
    if (backdrop.width !== frame.width || backdrop.height !== frame.height) {
        backdrop.width = frame.width
        backdrop.height = frame.height
    }
    backdropCtx.drawImage(frame, 0, 0)
}

let resizeTimer
addEventListener('resize', () => {
    clearTimeout(resizeTimer)
    resizeTimer = setTimeout(rebuildBackdrop, 150)
})

// ---- live preview -----------------------------------------------------------------------

function drawPreview() {
    if (!renderer || !video.videoWidth) return
    const frame = renderer.render(video, video.videoWidth, video.videoHeight)
    if (preview.width !== frame.width || preview.height !== frame.height) {
        preview.width = frame.width
        preview.height = frame.height
    }
    previewCtx.drawImage(frame, 0, 0)
}

let tick = 0
function loop() {
    if (playing && !rendering) {
        drawPreview()
        // the backdrop updates every other frame, or not at all for reduced motion
        if (!reduceMotion.matches && tick++ % 2 === 0) drawBackdrop()
    }
    requestAnimationFrame(loop)
}
requestAnimationFrame(loop)

function play() {
    playing = true
    video.play().catch(() => {})
    $('play').textContent = 'asciify pause'
}

$('play').addEventListener('click', () => {
    if (rendering) return
    if (playing) {
        playing = false
        video.pause()
        $('play').textContent = 'asciify play'
    } else play()
})

// ---- rendering and downloads ------------------------------------------------------------

function showError(message) {
    $('error').textContent = message ? `error: ${message}` : ''
    $('error').hidden = !message
}

function clearResult() {
    if (resultUrl) URL.revokeObjectURL(resultUrl)
    resultUrl = null
    $('result').hidden = true
    $('result-media').replaceChildren()
    showError('')
}

function setProgress(fraction) {
    const width = 20
    const filled = Math.round(fraction * width)
    $('progress-bar').textContent = `[${'#'.repeat(filled)}${'·'.repeat(width - filled)}]`
    $('progress-text').textContent = `${Math.round(fraction * 100)}%`
}

const formatSize = (bytes) => (bytes > 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.round(bytes / 1e3)} KB`)

$('render').addEventListener('click', async () => {
    if (rendering || !video.videoWidth) return
    if (format === 'mp4' && !canEncodeMp4()) return showError('this browser can’t encode mp4. try chrome, edge or safari, or export a gif.')

    clearResult()
    rendering = new AbortController()
    video.pause()
    $('render').disabled = true
    $('progress').hidden = false
    setProgress(0)

    const exporter = createRenderer(settings())
    const options = { signal: rendering.signal, onProgress: setProgress }
    try {
        const blob = format === 'mp4'
            ? await exportMp4(video, exporter, { ...options, fps: Number($('mp4-fps').value) })
            : await exportGif(video, exporter, { ...options, fps: Number($('gif-fps').value), width: Number($('gif-size').value) })
        resultUrl = URL.createObjectURL(blob)
        const media = format === 'mp4' ? document.createElement('video') : document.createElement('img')
        media.src = resultUrl
        if (format === 'mp4') Object.assign(media, { controls: true, loop: true, muted: true, autoplay: true, playsInline: true })
        else media.alt = 'Rendered ASCII GIF'
        $('result-media').replaceChildren(media)
        const name = `asciify_${fileName}.${format}`
        $('download').href = resultUrl
        $('download').download = name
        $('download').textContent = `download ${name}`
        $('result-name').textContent = name
        $('result-meta').textContent = `(${formatSize(blob.size)})`
        $('result').hidden = false
    } catch (error) {
        if (error.name !== 'AbortError') showError(error.message || 'something went wrong while rendering.')
    } finally {
        rendering = null
        $('render').disabled = false
        $('progress').hidden = true
        video.currentTime = 0
        if (playing) play()
    }
})

$('cancel').addEventListener('click', () => rendering?.abort())

// open on the example so there is always something to see
load('/example.mp4', 'jellyfish.mp4')
