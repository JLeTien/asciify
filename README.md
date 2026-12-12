# asciify

A lightweight Python script that converts your videos into coloured ASCII art animations.

## Features

- **Video to ASCII Conversion** — Transform any video into ASCII art
- **Colored ASCII** — Characters are colored to match the original video
- **Lifted Shadows** — Dark areas render as faint characters instead of empty space (adjustable, or off)
- **Side-by-Side Mode** — Show the original video next to its ASCII version
- **Customizable ASCII Sets** — Use different character sets for different effects
- **MP4 Output** — Exports an H.264 MP4 that plays in browsers
- **Fast** — Draws each frame directly, with no temporary files or HTML rendering

## Web App

The `web/` folder is a browser version: drop in a video, tune the look with a live preview, then download it as an **MP4** or **GIF**. Everything runs in your browser, so videos are never uploaded.

```bash
cd web
npm install
npm run dev      # http://localhost:5173
npm run build    # static site in web/dist
```

To deploy it on Vercel, import this repository and set the project's **Root Directory** to `web`; Vercel detects Vite and builds it automatically. MP4 export uses the browser's built-in video encoder (WebCodecs), available in current Chrome, Edge, Safari and Firefox; GIF export works everywhere.

## Requirements

- Python 3.8+
- OpenCV (`cv2`)
- Pillow (`PIL`)
- NumPy
- imageio-ffmpeg (for browser-friendly H.264 output; without it, OpenCV writes mp4v)

## Installation

1. Clone the repository:
```bash
git clone https://github.com/JLeTien/asciify.git
cd asciify
```

2. Create and activate a virtual environment:

**macOS/Linux:**
```bash
python3 -m venv venv
source venv/bin/activate
```

**Windows:**
```bash
python3 -m venv venv
venv\Scripts\activate
```

3. Install the dependencies:
```bash
pip install -r requirements.txt
```

## Usage

```bash
python asciify.py video/example.mp4
```

The output video is saved as `final_[videoname].mp4`, or wherever you point `-o`.

Some examples:

```bash
# the original video beside its ASCII version
python asciify.py video/example.mp4 --split

# more detail and a custom output path
python asciify.py video/example.mp4 --columns 120 -o jellyfish.mp4

# the classic look: pure brightness mapping, dark areas left empty
python asciify.py video/example.mp4 --lift 1 --glow 1
```

### Options

| Option | Default | What it does |
|---|---|---|
| `-o`, `--output` | `final_[name].mp4` | Where to save the video |
| `--columns` | `75` | Characters per row — more means more detail |
| `--font-size` | `16` | Character size in pixels |
| `--line-height` | `0.85` | Row height as a fraction of the font size |
| `--lift` | `0.55` | Brightens dark areas so they show as faint characters; `1` turns it off |
| `--glow` | `1.15` | Brightens characters and colours; `1` turns it off |
| `--split` | off | Shows the original video beside the ASCII version |
| `--font` | Menlo, DejaVu Sans Mono or Consolas | Path to a monospace `.ttf`/`.ttc` font |
| `--chars` | `" .:-=+*#%@&"` | Characters from darkest to brightest |

## How It Works

1. **Read Frames** — Reads the video one frame at a time
2. **Pixelate** — Shrinks each frame to one pixel per character, keeping its proportions once drawn in character cells
3. **Lift** — Optionally brightens dark areas so shadows still show detail
4. **ASCII Conversion** — Maps each pixel's brightness to a character, from darkest to brightest
5. **Colorize** — Colours each character with its pixel's colour
6. **Render** — Stamps pre-drawn character glyphs onto a black frame
7. **Video Assembly** — Writes each frame straight into the output MP4

## Output

Only the final video is written: there are no temporary image or HTML folders to clean up.

## Performance

Processing time depends on the video's length and the number of columns. A 7-second, 30fps clip converts in about 8 seconds on an Apple Silicon Mac.

## Future Improvements

- macOS Widget — Desktop application with drag-and-drop support for easy video conversion without using the terminal
- GUI — Interactive interface to customise or select ASCII character sets, pixelation levels, and colour palette settings in real-time

Feel free to leave comments for potential future improvements!
