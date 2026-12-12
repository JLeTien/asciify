import { createRenderer } from './ascii.js'
import { exportMp4, exportGif, canEncodeMp4 } from './export.js'

const $ = (id) => document.getElementById(id)
const video = $('video')
const preview = $('preview')
const previewCtx = preview.getContext('2d')

let renderer
let fileName = 'video'
let playing = true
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
        split: $('split').checked,
    }
}

function rebuild() {
    renderer = createRenderer(settings())
    for (const id of ['columns', 'lift', 'glow']) $(`${id}-out`).textContent = $(id).value
    $('custom-field').hidden = $('charset').value !== 'custom'
    if (video.paused) drawPreview()
}

for (const id of ['columns', 'lift', 'glow', 'charset', 'custom', 'split']) {
    $(id).addEventListener('input', rebuild)
}

for (const radio of document.querySelectorAll('input[name="format"]')) {
    radio.addEventListener('change', () => {
        const gif = radio.value === 'gif' && radio.checked
        $('gif-fields').hidden = !gif
        $('mp4-fps-field').hidden = gif
    })
}

// ---- loading a video --------------------------------------------------------------------

function load(src, name) {
    fileName = name.replace(/\.[^.]+$/, '') || 'video'
    clearResult()
    video.src = src
    video.load()
    video.addEventListener('loadeddata', () => {
        $('intro').hidden = true
        $('workspace').hidden = false
        $('meta').textContent = `${name} · ${video.videoWidth}×${video.videoHeight} · ${video.duration.toFixed(1)}s`
        rebuild()
        play()
    }, { once: true })
    video.addEventListener('error', () => showError('That file couldn’t be read as a video. Try an MP4, MOV or WebM.'), { once: true })
}

function loadFile(file) {
    if (!file) return
    if (!file.type.startsWith('video/')) return showError('Please choose a video file.')
    load(URL.createObjectURL(file), file.name)
}

$('file').addEventListener('change', (e) => loadFile(e.target.files[0]))
$('example').addEventListener('click', () => load('/example.mp4', 'jellyfish.mp4'))
$('change').addEventListener('click', () => {
    if (rendering) return
    video.pause()
    $('workspace').hidden = true
    $('intro').hidden = false
    $('file').value = ''
})

const dropzone = $('dropzone')
dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('is-over') })
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('is-over'))
dropzone.addEventListener('drop', (e) => {
    e.preventDefault()
    dropzone.classList.remove('is-over')
    loadFile(e.dataTransfer.files[0])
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

function loop() {
    if (playing && !rendering) drawPreview()
    requestAnimationFrame(loop)
}
requestAnimationFrame(loop)

function play() {
    playing = true
    video.play().catch(() => {})
    $('play').textContent = 'Pause'
}

$('play').addEventListener('click', () => {
    if (rendering) return
    if (playing) {
        playing = false
        video.pause()
        $('play').textContent = 'Play'
    } else play()
})

// ---- rendering and downloads ------------------------------------------------------------

function showError(message) {
    $('error').textContent = message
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
    const percent = Math.round(fraction * 100)
    $('progress-fill').style.width = `${percent}%`
    $('progress-text').textContent = `Rendering… ${percent}%`
}

const formatSize = (bytes) => (bytes > 1e6 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.round(bytes / 1e3)} KB`)

$('render').addEventListener('click', async () => {
    if (rendering) return
    const format = document.querySelector('input[name="format"]:checked').value
    if (format === 'mp4' && !canEncodeMp4()) return showError('This browser can’t encode MP4. Try Chrome, Edge or Safari, or export a GIF.')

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
        const download = $('download')
        download.href = resultUrl
        download.download = `asciify_${fileName}.${format}`
        download.textContent = `Download ${format.toUpperCase()}`
        $('result-meta').textContent = formatSize(blob.size)
        $('result').hidden = false
    } catch (error) {
        if (error.name !== 'AbortError') showError(error.message || 'Something went wrong while rendering.')
    } finally {
        rendering = null
        $('render').disabled = false
        $('progress').hidden = true
        video.currentTime = 0
        if (playing) play()
    }
})

$('cancel').addEventListener('click', () => rendering?.abort())
