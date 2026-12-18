"""Parse one page of a .drawio file into a drawable element model.

Standalone: no draw.io CLI, no network, nothing uploaded. Covers the mxGraph style subset real
architecture diagrams use: rect and rounded rect, folder, note, ellipse, rhombus, umlActor,
text-only cells, dashed group frames, "step" badges (arcSize=50), and edges with exit/entry
anchors, waypoints and endArrow=none. An unknown shape falls back to a plain box.

Compressed pages (base64 -> raw deflate -> URL-decode) are decoded automatically. Files with a
DOCTYPE or ENTITY declaration are refused, before and after decoding.
"""
from __future__ import annotations

import base64
import html as htmlmod
import re
import urllib.parse
import xml.etree.ElementTree as ET
import zlib
from pathlib import Path

from spec import ExplainerError

MAX_PAGE_BYTES = 20_000_000        # decoded size cap for one compressed page


class DrawioError(ExplainerError):
    pass


# ---------------------------------------------------------------- style + labels
def parse_style(s):
    d = {}
    for kv in (s or "").split(";"):
        if not kv:
            continue
        if "=" in kv:
            k, v = kv.split("=", 1)
            d[k] = v
        else:
            d[kv] = True
    return d


def html_to_runs(value):
    """HTML label -> list of lines, each a list of runs {text, bold, color, size}."""
    if not value:
        return []
    v = value.replace("\n", " ")
    v = re.sub(r"<br\s*/?>", "\x00", v, flags=re.I)
    v = re.sub(r"</?(div|p)\s*[^>]*>", "\x00", v, flags=re.I)

    lines, cur, stack, pos = [], [], [], 0
    tag_re = re.compile(r"<(/?)(\w+)([^>]*)>")

    def emit(txt):
        if not txt:
            return
        bold = any(s.get("bold") for s in stack)
        color = next((s["color"] for s in reversed(stack) if s.get("color")), None)
        size = next((s["size"] for s in reversed(stack) if s.get("size")), None)
        for i, piece in enumerate(txt.split("\x00")):
            if i:
                lines.append(cur[:])
                cur.clear()
            piece = htmlmod.unescape(htmlmod.unescape(piece))
            if piece:
                cur.append({"text": piece, "bold": bold, "color": color, "size": size})

    for m in tag_re.finditer(v):
        emit(v[pos:m.start()])
        pos = m.end()
        closing, name, attrs = m.group(1), m.group(2).lower(), m.group(3)
        if closing:
            for i in range(len(stack) - 1, -1, -1):
                if stack[i]["tag"] == name:
                    stack.pop(i)
                    break
        elif name in ("b", "strong"):
            stack.append({"tag": name, "bold": True})
        elif name in ("i", "em", "span", "font"):
            e = {"tag": name}
            c = re.search(r"color=['\"]?(#?\w+)", attrs)
            if c:
                e["color"] = c.group(1)
            s = re.search(r"font-size:\s*(\d+)", attrs)
            if s:
                e["size"] = float(s.group(1))
            stack.append(e)
    emit(v[pos:])
    lines.append(cur)
    return lines


def plain(lines):
    return " ".join(r["text"] for ln in lines for r in ln).strip()


# ---------------------------------------------------------------- edge geometry
def anchor_point(box, fx, fy):
    x, y, w, h = box
    return (x + fx * w, y + fy * h)


def clip_to_box(box, toward):
    """Point on the box border along the ray from its centre toward `toward`."""
    x, y, w, h = box
    cx, cy = x + w / 2, y + h / 2
    dx, dy = toward[0] - cx, toward[1] - cy
    if dx == 0 and dy == 0:
        return cx, cy
    sx = (w / 2) / abs(dx) if dx else float("inf")
    sy = (h / 2) / abs(dy) if dy else float("inf")
    s = min(sx, sy)
    return cx + dx * s, cy + dy * s


def _dir(fx, fy):
    if fx == 0:
        return (-1, 0)
    if fx == 1:
        return (1, 0)
    if fy == 0:
        return (0, -1)
    if fy == 1:
        return (0, 1)
    return (0, 0)


def orthogonal(a, adir, b, bdir, jetty=20):
    """Right-angle route from a (leaving along adir) to b (entering along bdir)."""
    pts = [a]
    p = (a[0] + adir[0] * jetty, a[1] + adir[1] * jetty) if adir != (0, 0) else a
    q = (b[0] + bdir[0] * jetty, b[1] + bdir[1] * jetty) if bdir != (0, 0) else b
    if p != a:
        pts.append(p)
    if abs(p[0] - q[0]) > 0.5 and abs(p[1] - q[1]) > 0.5:
        a_horiz, b_horiz = adir[1] == 0, bdir[1] == 0
        if a_horiz and b_horiz:
            mx = (p[0] + q[0]) / 2
            pts += [(mx, p[1]), (mx, q[1])]
        elif not a_horiz and not b_horiz:
            my = (p[1] + q[1]) / 2
            pts += [(p[0], my), (q[0], my)]
        elif a_horiz:
            pts.append((q[0], p[1]))
        else:
            pts.append((p[0], q[1]))
    if q != b:
        pts.append(q)
    pts.append(b)
    out = [pts[0]]
    for pt in pts[1:]:
        if abs(pt[0] - out[-1][0]) > 0.5 or abs(pt[1] - out[-1][1]) > 0.5:
            out.append(pt)
    return out


def edge_points(st, src, tgt, waypoints):
    """The polyline an edge follows."""
    if not src or not tgt:
        return []
    if "exitX" in st:
        fx, fy = float(st["exitX"]), float(st["exitY"])
        a, adir = anchor_point(src, fx, fy), _dir(fx, fy)
    else:
        ref = waypoints[0] if waypoints else (tgt[0] + tgt[2] / 2, tgt[1] + tgt[3] / 2)
        a, adir = clip_to_box(src, ref), (0, 0)
    if "entryX" in st:
        gx, gy = float(st["entryX"]), float(st["entryY"])
        b, bdir = anchor_point(tgt, gx, gy), _dir(gx, gy)
    else:
        ref = waypoints[-1] if waypoints else a
        b, bdir = clip_to_box(tgt, ref), (0, 0)

    orth = st.get("edgeStyle") == "orthogonalEdgeStyle"
    if waypoints:
        pts = [a]
        for wp in waypoints:
            pts += orthogonal(pts[-1], (0, 0), wp, (0, 0))[1:] if orth else [wp]
        pts += orthogonal(pts[-1], (0, 0), b, bdir)[1:] if orth else [b]
    elif orth:
        pts = orthogonal(a, adir, b, bdir)
    else:
        pts = [a, b]
    return pts if len(pts) >= 2 else []


# ---------------------------------------------------------------- file + pages
def _refuse_dtd(text, where):
    if re.search(r"<!(DOCTYPE|ENTITY)", text, flags=re.I):
        raise DrawioError(f"{where}: DOCTYPE/ENTITY declarations are not allowed in a .drawio "
                          "file. Re-export it from draw.io.")


def _parse(text, where):
    _refuse_dtd(text, where)
    try:
        return ET.fromstring(text)
    except ET.ParseError as e:
        raise DrawioError(f"{where}: not valid XML ({e})") from e


def decode_page(data: str, where="page") -> str:
    """Compressed <diagram> text -> mxGraphModel XML text."""
    try:
        raw = base64.b64decode("".join(data.split()), validate=False)
        d = zlib.decompressobj(-15)
        out = d.decompress(raw, MAX_PAGE_BYTES)
        if d.unconsumed_tail:
            raise DrawioError(f"{where}: compressed page is larger than "
                              f"{MAX_PAGE_BYTES // 1_000_000} MB when decoded")
        return urllib.parse.unquote(out.decode("utf-8"))
    except (ValueError, zlib.error) as e:
        raise DrawioError(f"{where}: cannot decode the compressed page ({e})") from e


def pages(path):
    """[(name, mxGraphModel element)] for every diagram in the file."""
    path = Path(path)
    if not path.is_file():
        raise DrawioError(f"drawio file not found: {path}")
    root = _parse(path.read_text(encoding="utf-8", errors="replace"), str(path))
    if root.tag != "mxfile":
        model = root if root.tag == "mxGraphModel" else root.find(".//mxGraphModel")
        if model is None:
            raise DrawioError(f"{path}: no mxGraphModel found")
        return [(path.stem, model)]
    out = []
    for i, d in enumerate(root.findall("diagram")):
        name = d.get("name") or f"page{i + 1}"
        model = d.find("mxGraphModel")
        if model is None:
            text = (d.text or "").strip()
            if not text:
                raise DrawioError(f"{path}: page {name!r} is empty")
            model = _parse(decode_page(text, f"{path} page {name!r}"), f"{path} page {name!r}")
        out.append((name, model))
    return out


def page_names(path):
    return [n for n, _ in pages(path)]


# ---------------------------------------------------------------- cells
SKIP_IDS = {"0", "1"}


def classify(style, st, geometry):
    if "dashPattern=8 6" in style or st.get("container") == "1" and st.get("dashed") == "1":
        return "group"
    if "arcSize=50" in style and geometry is not None:
        w, h = float(geometry.get("width") or 0), float(geometry.get("height") or 0)
        if abs(w - h) < 4 and w <= 48:
            return "step"
    if st.get("text") or st.get("fillColor") == "none" and st.get("strokeColor") == "none":
        return "text"
    shape = st.get("shape")
    if shape == "umlActor":
        return "actor"
    if shape == "folder":
        return "folder"
    if shape == "note":
        return "note"
    if st.get("ellipse"):
        return "ellipse"
    if st.get("rhombus"):
        return "diamond"
    return "box"


def _cells(model):
    """(id, mxCell, label, parent) for every cell, unwrapping <object>/<UserObject>."""
    wrapped = {}
    for node in model.iter():
        if node.tag in ("object", "UserObject"):
            cell = node.find("mxCell")
            if cell is not None:
                wrapped[id(cell)] = node
    for node in model.iter("mxCell"):
        w = wrapped.get(id(node))
        if w is None:
            yield node.get("id"), node, node.get("value") or "", node.get("parent")
        else:
            label = w.get("label") if w.get("label") is not None else (w.get("value") or "")
            yield w.get("id"), node, label, node.get("parent")


def load_page(path, page=None, skip_ids=()):
    """-> dict(name, els{id: element}, order[id], bounds(x0, y0, x1, y1))"""
    found = pages(path)
    if page is None:
        name, model = found[0]
    else:
        match = [(n, m) for n, m in found if n == page] or \
                [(n, m) for n, m in found if page.lower() in (n or "").lower()]
        if not match:
            raise DrawioError(f"{path}: no page matching {page!r}. Pages: "
                              + ", ".join(repr(n) for n, _ in found))
        name, model = match[0]

    skip = SKIP_IDS | set(skip_ids)
    cells = list(_cells(model))

    # draw.io stores a child's position relative to its parent group or container. Collect
    # every vertex's own offset first (skipped cells too: their children still need it), then
    # resolve absolute positions by walking up the parents.
    parent_of, offset = {}, {}
    for cid, c, _, parent in cells:
        parent_of[cid] = parent
        g = c.find("mxGeometry")
        if c.get("vertex") == "1" and g is not None and g.get("relative") != "1":
            offset[cid] = (float(g.get("x") or 0), float(g.get("y") or 0))

    def origin(pid, depth=0):
        """Absolute top-left of container `pid` (0, 0 for layers and the root)."""
        if pid not in offset or depth > 50:
            return (0.0, 0.0)
        ox, oy = origin(parent_of.get(pid), depth + 1)
        return (ox + offset[pid][0], oy + offset[pid][1])

    edge_ids = {cid for cid, c, _, _ in cells if c.get("edge") == "1"}
    edge_text: dict[str, list] = {}
    geo, els, order = {}, {}, []
    for cid, c, label, parent in cells:
        if cid in skip:
            continue
        g0 = c.find("mxGeometry")
        if c.get("vertex") == "1" and (parent in edge_ids or (
                g0 is not None and g0.get("relative") == "1")):
            # an edge label: its position is relative to the edge. Its text joins the edge's
            # label; it is never a box and never counts toward the bounds.
            edge_text.setdefault(parent, []).append(plain(html_to_runs(label)))
            continue
        st = parse_style(c.get("style"))
        g = c.find("mxGeometry")
        if c.get("vertex") == "1" and g is not None:
            x, y, w, h = (float(g.get(k) or 0) for k in ("x", "y", "width", "height"))
            ox, oy = origin(parent)
            geo[cid] = (x + ox, y + oy, w, h)
            els[cid] = dict(id=cid, kind=classify(c.get("style") or "", st, g), box=geo[cid],
                            st=st, lines=html_to_runs(label))
        elif c.get("edge") == "1":
            wps = []
            arr = g.find("Array") if g is not None else None
            if arr is not None:
                ox, oy = origin(parent)
                wps = [(float(p.get("x") or 0) + ox, float(p.get("y") or 0) + oy)
                       for p in arr.findall("mxPoint")]
            els[cid] = dict(id=cid, kind="edge", st=st, src=c.get("source"),
                            tgt=c.get("target"), wps=wps, label=plain(html_to_runs(label)))
        else:
            continue
        order.append(cid)

    for cid, e in els.items():
        if e["kind"] == "edge":
            if not e["label"] and edge_text.get(cid):
                e["label"] = " ".join(t for t in edge_text[cid] if t)
            e["pts"] = edge_points(e["st"], geo.get(e["src"]), geo.get(e["tgt"]), e["wps"])
    for cid in [c for c, e in els.items() if e["kind"] == "edge" and len(e["pts"]) < 2]:
        del els[cid]                     # an edge with a missing end cannot be drawn
        order.remove(cid)
    if not geo:
        raise DrawioError(f"{path}: page {name!r} has no vertices")
    pts = [pt for e in els.values() if e["kind"] == "edge" for pt in e["pts"]]
    xs = [b[0] for b in geo.values()] + [b[0] + b[2] for b in geo.values()] + [p[0] for p in pts]
    ys = [b[1] for b in geo.values()] + [b[1] + b[3] + (20 if els[c]["kind"] == "actor" else 0)
                                  for c, b in geo.items()] + [p[1] for p in pts]
    return dict(name=name, els=els, order=order, bounds=(min(xs), min(ys), max(xs), max(ys)))


def load_diagrams(spec):
    """{scene id: page} for every drawio scene of a spec; errors name the scene."""
    out = {}
    for i, sc in enumerate(spec["scenes"], 1):
        src = sc["source"]
        if src["type"] == "drawio":
            try:
                out[sc["id"]] = load_page(src["path"], src.get("page"), src.get("skip", ()))
            except DrawioError as e:
                raise DrawioError(f"scene {i} ({sc['id']}): {e}") from None
    return out


def describe(path, page=None):
    """Text for `explainer.py drawio FILE [PAGE]`."""
    if page is None:
        names = page_names(path)
        lines = [f"{path}: {len(names)} page(s)"] + [f"  {n!r}" for n in names]
        return "\n".join(lines + ["", "Pass a page name to list its cells."])
    sc = load_page(path, page)
    lines = [f"page {sc['name']!r}: {len(sc['els'])} cells, bounds {tuple(round(v) for v in sc['bounds'])}",
             "", f"{'id':<18}{'kind':<9}{'stroke':<10}label"]
    for cid in sc["order"]:
        e = sc["els"][cid]
        lbl = e["label"] if e["kind"] == "edge" else plain(e["lines"])
        lines.append(f"{cid:<18}{e['kind']:<9}{str(e['st'].get('strokeColor') or '-'):<10}{lbl[:70]}")
    return "\n".join(lines)
