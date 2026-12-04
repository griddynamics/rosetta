import base64
import urllib.parse
import zlib

import pytest

import drawio as D


def compress(xml):
    c = zlib.compressobj(wbits=-15)
    raw = c.compress(urllib.parse.quote(xml, safe="").encode()) + c.flush()
    return base64.b64encode(raw).decode()


MODEL = ('<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>'
         '<mxCell id="p" value="P" style="rounded=1;" vertex="1" parent="1">'
         '<mxGeometry x="10" y="20" width="100" height="50" as="geometry"/></mxCell>'
         '<mxCell id="q" value="Q" style="rounded=1;" vertex="1" parent="1">'
         '<mxGeometry x="300" y="20" width="100" height="50" as="geometry"/></mxCell>'
         '<mxCell id="e" style="endArrow=none;" edge="1" source="p" target="q" parent="1">'
         '<mxGeometry relative="1" as="geometry"/></mxCell></root></mxGraphModel>')


def test_pages_and_cells(work):
    assert D.page_names(work / "flow.drawio") == ["one", "two"]
    page = D.load_page(work / "flow.drawio", "one")
    assert page["order"] == ["grp", "a", "b", "c", "e1", "e2"]
    kinds = {i: e["kind"] for i, e in page["els"].items()}
    assert kinds == {"grp": "group", "a": "box", "b": "folder", "c": "actor",
                     "e1": "edge", "e2": "edge"}
    assert D.plain(page["els"]["a"]["lines"]) == "Source repos"


def test_page_match_is_case_insensitive_substring_and_errors_list_pages(work):
    assert D.load_page(work / "flow.drawio", "TW")["name"] == "two"
    with pytest.raises(D.DrawioError, match="Pages: 'one', 'two'"):
        D.load_page(work / "flow.drawio", "zzz")


def test_group_offsets_for_vertices_and_waypoints(work):
    page = D.load_page(work / "flow.drawio", "one")
    # a is at (30, 60) inside grp at (40, 40)
    assert page["els"]["a"]["box"] == (70.0, 100.0, 120.0, 60.0)
    # the waypoint of e1 is in layer 1 (no offset) -> unchanged
    assert page["els"]["e1"]["wps"] == [(30.0, 20.0)]


def test_nested_container_offsets_accumulate(tmp_path):
    xml = ('<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>'
           '<mxCell id="o" vertex="1" parent="1"><mxGeometry x="100" y="100" width="300" height="300" as="geometry"/></mxCell>'
           '<mxCell id="i" vertex="1" parent="o"><mxGeometry x="10" y="10" width="200" height="200" as="geometry"/></mxCell>'
           '<mxCell id="leaf" vertex="1" parent="i"><mxGeometry x="5" y="6" width="20" height="20" as="geometry"/></mxCell>'
           '<mxCell id="e" edge="1" source="leaf" target="o" parent="i"><mxGeometry relative="1" as="geometry">'
           '<Array as="points"><mxPoint x="50" y="50"/></Array></mxGeometry></mxCell>'
           '</root></mxGraphModel>')
    f = tmp_path / "n.drawio"
    f.write_text(xml)
    page = D.load_page(f)
    assert page["els"]["leaf"]["box"][:2] == (115.0, 116.0)
    assert page["els"]["e"]["wps"] == [(160.0, 160.0)]


def test_compressed_page_is_decoded(tmp_path):
    f = tmp_path / "c.drawio"
    f.write_text(f'<mxfile><diagram name="zip">{compress(MODEL)}</diagram></mxfile>')
    page = D.load_page(f, "zip")
    assert page["order"] == ["p", "q", "e"]
    assert page["els"]["e"]["st"]["endArrow"] == "none"


def test_doctype_and_entity_refused(tmp_path):
    f = tmp_path / "x.drawio"
    f.write_text('<!DOCTYPE foo [<!ENTITY a "b">]><mxfile><diagram name="d">x</diagram></mxfile>')
    with pytest.raises(D.DrawioError, match="DOCTYPE/ENTITY"):
        D.pages(f)


def test_doctype_inside_compressed_page_refused(tmp_path):
    evil = '<!DOCTYPE m [<!ENTITY a "b">]>' + MODEL
    f = tmp_path / "x.drawio"
    f.write_text(f'<mxfile><diagram name="d">{compress(evil)}</diagram></mxfile>')
    with pytest.raises(D.DrawioError, match="DOCTYPE/ENTITY"):
        D.pages(f)


def test_garbage_compressed_page(tmp_path):
    f = tmp_path / "x.drawio"
    f.write_text('<mxfile><diagram name="d">!!!notbase64!!!</diagram></mxfile>')
    with pytest.raises(D.DrawioError, match="cannot decode"):
        D.pages(f)


def test_endarrow_none_is_kept_in_style(tmp_path):
    f = tmp_path / "e.drawio"
    f.write_text(f"<mxfile><diagram name='d'>{MODEL}</diagram></mxfile>")
    assert D.load_page(f)["els"]["e"]["st"]["endArrow"] == "none"


def test_object_wrapper_is_unwrapped(tmp_path):
    xml = ('<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>'
           '<object id="w" label="Wrapped"><mxCell style="rounded=1;" vertex="1" parent="1">'
           '<mxGeometry x="0" y="0" width="80" height="40" as="geometry"/></mxCell></object>'
           '</root></mxGraphModel>')
    f = tmp_path / "o.drawio"
    f.write_text(xml)
    page = D.load_page(f)
    assert page["order"] == ["w"] and D.plain(page["els"]["w"]["lines"]) == "Wrapped"


def test_skip_ids_and_describe(work):
    page = D.load_page(work / "flow.drawio", "one", ["grp"])
    assert "grp" not in page["els"]
    text = D.describe(work / "flow.drawio", "one")
    assert "e1" in text and "edge" in text and "reads" in text
    assert "2 page(s)" in D.describe(work / "flow.drawio")


def test_edge_without_endpoint_is_dropped(tmp_path):
    xml = ("<mxGraphModel><root><mxCell id='0'/><mxCell id='1' parent='0'/>"
           "<mxCell id='v' vertex='1' parent='1'><mxGeometry x='0' y='0' width='9' height='9' as='geometry'/></mxCell>"
           "<mxCell id='e' edge='1' source='v' target='gone' parent='1'><mxGeometry relative='1' as='geometry'/></mxCell>"
           "</root></mxGraphModel>")
    f = tmp_path / "d.drawio"
    f.write_text(xml)
    assert D.load_page(f)["order"] == ["v"]


def test_orthogonal_route_is_right_angled():
    pts = D.orthogonal((0, 0), (1, 0), (100, 50), (-1, 0))
    assert all(a[0] == b[0] or a[1] == b[1] for a, b in zip(pts, pts[1:]))


def test_edge_label_children_are_not_boxes_and_do_not_stretch_bounds(tmp_path):
    xml = ('<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>'
           '<mxCell id="a" vertex="1" parent="1"><mxGeometry x="100" y="100" width="50" height="40" as="geometry"/></mxCell>'
           '<mxCell id="b" vertex="1" parent="1"><mxGeometry x="400" y="100" width="50" height="40" as="geometry"/></mxCell>'
           '<mxCell id="e" edge="1" source="a" target="b" parent="1"><mxGeometry relative="1" as="geometry"/></mxCell>'
           '<mxCell id="lbl" value="over HTTP" style="edgeLabel;html=1;" vertex="1" connectable="0" parent="e">'
           '<mxGeometry x="-0.1" relative="1" as="geometry"><mxPoint as="offset"/></mxGeometry></mxCell>'
           '</root></mxGraphModel>')
    f = tmp_path / "l.drawio"
    f.write_text(xml)
    page = D.load_page(f)
    assert page["order"] == ["a", "b", "e"] and "lbl" not in page["els"]
    assert page["els"]["e"]["label"] == "over HTTP"
    assert page["bounds"][0] == 100 and page["bounds"][1] == 100      # nothing near the origin
