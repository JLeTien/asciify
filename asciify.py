from PIL import Image, ImageDraw, ImageFont
import argparse
import cv2
import numpy as np
import os

DEFAULT_ASCII = [" ",".",":","-","=","+","*","#","%","@","&"]

# Monospace fonts tried in order when no --font is given (macOS, Linux, Windows).
FONT_CANDIDATES = [
    ("/System/Library/Fonts/Menlo.ttc", 1),
    ("/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf", 0),
    ("C:/Windows/Fonts/consolab.ttf", 0),
]

# This function loads the font the characters are drawn in, falling back to Pillow's built-in font.
def load_font(path, size):
    candidates = [(path, 0)] if path else FONT_CANDIDATES
    for font_path, index in candidates:
        if os.path.exists(font_path):
            return ImageFont.truetype(font_path, size, index=index)
    return ImageFont.load_default(size)

# This function draws every character once into a cell-sized mask, so frames can be built from these stamps.
# Cells are as wide as the widest character and `line_height` times the font size tall.
def make_glyphs(ascii_string, font, size, line_height):
    cell_w = max(1, round(max(font.getlength(c) for c in ascii_string)))
    cell_h = max(1, round(size * line_height))
    glyphs = []
    for char in ascii_string:
        mask = Image.new("L", (cell_w, cell_h), 0)
        draw = ImageDraw.Draw(mask)
        left, top, right, bottom = draw.textbbox((0, 0), char, font=font)
        draw.text(((cell_w - (right - left)) / 2 - left, (cell_h - (bottom - top)) / 2 - top), char, fill=255, font=font)
        glyphs.append(np.asarray(mask, np.float32) / 255)
    return np.stack(glyphs)

# This function shrinks a frame to one pixel per character, keeping its shape once drawn in cells.
def pixelate_image(frame, columns, cell_w, cell_h):
    height, width = frame.shape[:2]
    rows = max(1, round(height / width * columns * cell_w / cell_h))
    return cv2.resize(frame, (columns, rows), interpolation=cv2.INTER_AREA).astype(np.float32) / 255

# This function picks a character for each pixel from its brightness and colours it with the pixel's colour.
# `lift` below 1 brightens dark areas first, so they show as faint characters instead of empty space,
# and `glow` brightens everything a little more; a lift and glow of 1 keep the original mapping exactly.
def ascii_conversion(pixels, ascii_string, lift, glow):
    brightness = pixels @ np.array([0.299, 0.587, 0.114], np.float32)
    if lift != 1 or glow != 1:
        brightness = np.clip(brightness ** lift * glow, 0, 1)
        pixels = np.clip(pixels ** lift * glow, 0, 1)
    index = np.minimum((len(ascii_string) * brightness).astype(int), len(ascii_string) - 1)
    return index, pixels * 255

# This function stamps each character's glyph in its colour onto a black background.
def draw_ascii(index, colours, glyphs):
    rows, columns = index.shape
    cell_h, cell_w = glyphs.shape[1:]
    masks = glyphs[index]                                        # (rows, columns, cell_h, cell_w)
    art = masks[..., None] * colours[:, :, None, None, :]
    return art.transpose(0, 2, 1, 3, 4).reshape(rows * cell_h, columns * cell_w, 3).astype(np.uint8)

# This function places the original frame beside its ASCII version, both at the same height.
def side_by_side(frame, art):
    height = art.shape[0]
    width = round(frame.shape[1] * height / frame.shape[0])
    original = cv2.resize(frame, (width, height), interpolation=cv2.INTER_AREA)
    return np.concatenate([original, art], axis=1)

# This function opens the output video. H.264 (playable in browsers) needs imageio-ffmpeg;
# without it OpenCV writes mp4v, which plays in most desktop players.
def open_writer(path, size, fps):
    try:
        import imageio_ffmpeg
        writer = imageio_ffmpeg.write_frames(path, size, fps=fps, codec="libx264", pix_fmt_out="yuv420p", quality=None,
                                             macro_block_size=1, output_params=["-crf", "20", "-movflags", "+faststart"])
        writer.send(None)
        return lambda frame: writer.send(np.ascontiguousarray(frame).tobytes()), writer.close
    except ImportError:
        writer = cv2.VideoWriter(path, cv2.VideoWriter_fourcc("m", "p", "4", "v"), fps, size)
        return lambda frame: writer.write(cv2.cvtColor(frame, cv2.COLOR_RGB2BGR)), writer.release

def main():
    parser = argparse.ArgumentParser(description="Convert a video into coloured ASCII art.")
    parser.add_argument("video", help="path to the input video")
    parser.add_argument("-o", "--output", help="output path (default: final_<name>.mp4)")
    parser.add_argument("--columns", type=int, default=75, help="characters per row (default: 75)")
    parser.add_argument("--font-size", type=int, default=16, help="character size in pixels (default: 16)")
    parser.add_argument("--line-height", type=float, default=0.85, help="row height as a fraction of the font size (default: 0.85)")
    parser.add_argument("--lift", type=float, default=0.55, help="brighten dark areas: 1 keeps the original mapping, lower shows more (default: 0.55)")
    parser.add_argument("--glow", type=float, default=1.15, help="brighten characters and colours: 1 keeps the original (default: 1.15)")
    parser.add_argument("--split", action="store_true", help="show the original video beside the ASCII version")
    parser.add_argument("--font", help="path to a monospace .ttf/.ttc font")
    parser.add_argument("--chars", default="".join(DEFAULT_ASCII), help="characters from darkest to brightest")
    args = parser.parse_args()

    video_name = os.path.splitext(os.path.basename(args.video))[0]
    output = args.output or "final_{0}.mp4".format(video_name)
    ascii_string = list(args.chars)
    glyphs = make_glyphs(ascii_string, load_font(args.font, args.font_size), args.font_size, args.line_height)

    video = cv2.VideoCapture(args.video)
    fps = video.get(cv2.CAP_PROP_FPS)
    total = int(video.get(cv2.CAP_PROP_FRAME_COUNT))
    write, close = None, None
    count = 0

    # convert each frame straight to ASCII and write it, without any temporary files
    success, image = video.read()
    while success:
        frame = cv2.cvtColor(image, cv2.COLOR_BGR2RGB)
        pixels = pixelate_image(frame, args.columns, glyphs.shape[2], glyphs.shape[1])
        index, colours = ascii_conversion(pixels, ascii_string, args.lift, args.glow)
        art = draw_ascii(index, colours, glyphs)
        out = side_by_side(frame, art) if args.split else art
        out = out[: out.shape[0] // 2 * 2, : out.shape[1] // 2 * 2]   # H.264 needs even dimensions

        if write is None:
            write, close = open_writer(output, (out.shape[1], out.shape[0]), fps)
        write(out)
        count += 1
        if count % 30 == 0:
            print("{0}/{1} frames".format(count, total))
        success, image = video.read()

    if close:
        close()
    print("Saved {0} frames to {1}".format(count, output))

if __name__ == "__main__":
    main()
