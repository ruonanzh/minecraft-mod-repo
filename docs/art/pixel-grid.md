# Optional character grids

A PNG drawn by hand or by code works directly with `preview_art`.
A text grid offers another way to draw. Save it as a `.sprite` file inside the mod.
Each character describes one pixel. The period means transparent. Other keys take six hexadecimal RGB digits after a hash.

```text
palette tones
. = transparent
d = #392E49
m = #9564B8
h = #F7D8FE
sprite sample 4x3
.mm.
mmmm
.mm.
shade sphere 0 0 4 3 d m h
end
```

The declared width counts characters per row. Height counts rows. Blank lines and lines starting with a hash are comments.
A sheet can contain several named sprites. Select one with the `sprite` parameter.

An optional shade line follows the rows. Give the shape, left column, top row, width, height and three opaque keys.
Coordinates start at zero. The keys represent dark, base and light. Shading affects the base key inside the rectangle.
Shapes include `sphere`, `bevel`, `cylinder_upright` and `cylinder_side`.

Paths for `input`, `out`, `top` and `right` can start at the bound mod or the workspace root.
For a mod named `example`, `.preview/icon.png` and `your_mods/example/.preview/icon.png` refer to the same file.
Export writes the original dimensions regardless of the preview scale. A new export replaces the destination.
The reader accepts noninterlaced PNGs with 1-, 2-, 4- or 8-bit indexed color or 8-bit RGB or RGBA. Indexed colors retain palette transparency.
Grayscale PNGs support 1, 2, 4, 8 and 16 bits. Grayscale with alpha supports 8 and 16 bits per channel.
Previews and processed PNGs use 8-bit RGBA.
Views include `original`, `zoom`, `inventory`, `tile` and `cube`. No view creates a delivery page.
