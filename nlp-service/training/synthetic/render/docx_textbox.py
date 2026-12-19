"""DOCX rendering with two anchored DrawingML text boxes."""
from __future__ import annotations

import io
from xml.sax.saxutils import escape

from docx import Document as WordDocument
from lxml import etree

from training.synthetic.render import blocks as blk
from training.synthetic.render.docx_backend import (
    CREATED,
    _family,
    _setup_normal_style,
    _setup_page,
)
from training.synthetic.render.layouts import SIDEBAR_SHADE_HEX
from training.synthetic.render.jobs import RenderJob

EMU_PER_MM = 36000
PAGE_WIDTH_MM = 210.0
PAGE_HEIGHT_MM = 297.0
GAP_MM = 3.0
LEFT_FRACTION = 0.34
BODY_HEX = "1A1A1A"

_NS = (
    ('xmlns:w', "http://schemas.openxmlformats.org/wordprocessingml/2006/main"),
    ('xmlns:wp', "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"),
    ('xmlns:a', "http://schemas.openxmlformats.org/drawingml/2006/main"),
    ('xmlns:wps', "http://schemas.microsoft.com/office/word/2010/wordprocessingShape"),
    ('xmlns:r', "http://schemas.openxmlformats.org/officeDocument/2006/relationships"),
)

_ANCHOR = """
<w:r {namespaces}>
  <w:drawing>
    <wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="{relative_height}" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1">
      <wp:simplePos x="0" y="0"/>
      <wp:positionH relativeFrom="page"><wp:posOffset>{x}</wp:posOffset></wp:positionH>
      <wp:positionV relativeFrom="page"><wp:posOffset>{y}</wp:posOffset></wp:positionV>
      <wp:extent cx="{cx}" cy="{cy}"/>
      <wp:effectExtent l="0" t="0" r="0" b="0"/>
      <wp:wrapNone/>
      <wp:docPr id="{shape_id}" name="{name}"/>
      <wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr>
      <a:graphic>
        <a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">
          <wps:wsp>
            <wps:cNvSpPr txBox="1"/>
            <wps:spPr>
              <a:xfrm><a:off x="0" y="0"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm>
              <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
              {fill}
            </wps:spPr>
            <wps:txbx><w:txbxContent>{content}</w:txbxContent></wps:txbx>
            <wps:bodyPr rot="0" vert="horz" wrap="square" lIns="72000" tIns="72000" rIns="72000" bIns="72000" anchor="t" anchorCtr="0"><a:noAutofit/></wps:bodyPr>
          </wps:wsp>
        </a:graphicData>
      </a:graphic>
    </wp:anchor>
  </w:drawing>
</w:r>
"""


def _paragraph_xml(
    text: str,
    family: str,
    size_pt: float,
    bold: bool,
    color_hex: str,
    space_before: int = 0,
) -> str:
    half_points = max(2, round(size_pt * 2))
    run_props = (
        f'<w:rPr><w:rFonts w:ascii="{escape(family)}" w:hAnsi="{escape(family)}"/>'
        f'{"<w:b/>" if bold else ""}'
        f'<w:sz w:val="{half_points}"/><w:szCs w:val="{half_points}"/>'
        f'<w:color w:val="{color_hex}"/></w:rPr>'
    )
    return (
        f'<w:p><w:pPr><w:spacing w:before="{space_before}" w:after="20"/></w:pPr>'
        f'<w:r>{run_props}<w:t xml:space="preserve">{escape(text)}</w:t></w:r></w:p>'
    )


def _sections_xml(sections, theme: blk.Theme) -> str:
    family = _family(theme)
    accent = theme.accent_hex.lstrip("#").upper()
    parts: list[str] = []
    for section in sections:
        parts.append(
            _paragraph_xml(section.heading, family, theme.base_pt * 1.2, True, accent, 80)
        )
        for line in section.lines:
            if line.strip():
                parts.append(_paragraph_xml(line, family, theme.base_pt, False, BODY_HEX))
    return "".join(parts)


def _anchor_element(
    name: str, shape_id: int, relative_height: int, x: int, y: int, cx: int, cy: int,
    fill_hex: str | None, content: str,
) -> etree._Element:
    fill = (
        f'<a:solidFill><a:srgbClr val="{fill_hex.lstrip("#").upper()}"/></a:solidFill>'
        if fill_hex
        else ""
    )
    xml = _ANCHOR.format(
        namespaces=" ".join(f'{key}="{value}"' for key, value in _NS),
        relative_height=relative_height,
        x=x,
        y=y,
        cx=cx,
        cy=cy,
        shape_id=shape_id,
        name=name,
        fill=fill,
        content=content,
    )
    return etree.fromstring(xml.encode("utf-8"))


def _partition(job: RenderJob):
    left, right = [], []
    for section in job.sections:
        kind = blk.classify_section(section.heading, job.section_names)
        (left if kind in ("personal_details", "skills", "certifications") else right).append(section)
    return left, right


def render_docx_textboxes(job: RenderJob, theme: blk.Theme) -> bytes:
    """Render the resume as one shaded sidebar box and one body box, both anchored."""
    word = WordDocument()
    _setup_page(word, theme)
    _setup_normal_style(word, theme)

    left_sections, right_sections = _partition(job)
    text_width_emu = int((PAGE_WIDTH_MM - 2 * theme.margin_mm) * EMU_PER_MM)
    left_width = int(text_width_emu * LEFT_FRACTION)
    gap = int(GAP_MM * EMU_PER_MM)
    right_width = text_width_emu - left_width - gap
    top = int(theme.margin_mm * EMU_PER_MM)
    height = int((PAGE_HEIGHT_MM - 2 * theme.margin_mm) * EMU_PER_MM)
    left_x = top
    right_x = left_x + left_width + gap

    paragraph = word.add_paragraph()
    paragraph._p.append(
        _anchor_element(
            "Sidebar", 1, 251658240, left_x, top, left_width, height,
            SIDEBAR_SHADE_HEX, _sections_xml(left_sections, theme),
        )
    )
    paragraph._p.append(
        _anchor_element(
            "Body", 2, 251658241, right_x, top, right_width, height,
            None, _sections_xml(right_sections, theme),
        )
    )

    properties = word.core_properties
    properties.author = ""
    properties.last_modified_by = ""
    properties.title = ""
    properties.revision = 1
    properties.created = CREATED
    properties.modified = CREATED

    buffer = io.BytesIO()
    word.save(buffer)
    return buffer.getvalue()
