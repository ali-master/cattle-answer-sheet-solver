# /// script
# requires-python = ">=3.11,<3.14"
# dependencies = ["fonttools==4.69.1", "uharfbuzz==0.57.0"]
# ///
"""Run uv run scripts/build-report-fonts.py only when updating Estedad (SIL OFL)."""

from pathlib import Path

import uharfbuzz as hb
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

FONTS = Path(__file__).resolve().parents[1] / "src/fonts"
# Force each joining form in isolation so neighboring letters don't affect spacing.
FORMS = {"isol": "{}", "init": "{}\u200d", "medi": "\u200d{}\u200d", "fina": "\u200d{}"}


def compose(font, shaper, text):
    buf = hb.Buffer()
    buf.add_str(text)
    buf.guess_segment_properties()
    buf.language = "fa"
    hb.shape(shaper, buf, {"rlig": False, "ccmp": False})
    pen = TTGlyphPen(font.getGlyphSet())
    advance = 0
    for info, pos in zip(buf.glyph_infos, buf.glyph_positions):
        part = font.getGlyphName(info.codepoint)
        if part != "space":
            pen.addComponent(part, (1, 0, 0, 1, advance + pos.x_offset, pos.y_offset))
        advance += pos.x_advance
    composite = pen.glyph()
    composite.recalcBounds(font["glyf"])
    return composite, advance


def build(weight):
    source = FONTS / f"Estedad-{weight}.ttf"
    font = TTFont(source, recalcTimestamp=False)
    shaper = hb.Font(hb.Face(source.read_bytes()))
    metrics = font["hmtx"]
    vertical = font.get("vmtx")
    gsub = font["GSUB"].table
    # Typst can map both the base and its detached dots to the same Unicode
    # character in PDF. Reuse the original outlines in one composite instead.
    for feature in gsub.FeatureList.FeatureRecord:
        form = feature.FeatureTag
        if form not in FORMS:
            continue
        for index in feature.Feature.LookupListIndex:
            for subtable in gsub.LookupList.Lookup[index].SubTable:
                for code, name in font.getBestCmap().items():
                    if not 0x621 <= code <= 0x6FF or len(subtable.mapping.get(name, [])) < 2:
                        continue
                    text = FORMS[form].format(chr(code))
                    composite, advance = compose(font, shaper, text)
                    target = f"report{code:04X}.{form}"
                    font["glyf"][target] = composite
                    metrics[target] = (advance, composite.xMin)
                    if vertical:
                        vertical[target] = vertical[name]
                    subtable.mapping[name] = [target]

    font.setGlyphOrder(font["glyf"].glyphOrder)
    for record in font["name"].names:
        if record.nameID in (1, 3, 4, 6, 16):
            family = "EstedadReport" if record.nameID == 6 else "Estedad Report"
            record.string = record.toUnicode().replace("Estedad", family)
    font.save(FONTS / f"EstedadReport-{weight}.ttf")


for style in ("Regular", "Bold"):
    build(style)
