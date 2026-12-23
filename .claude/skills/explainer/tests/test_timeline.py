import json

import pytest

import timeline as T
from spec import load_spec

DIAGRAMS = {"flow": {"order": ["grp", "a", "b", "c", "e1", "e2"]}}


@pytest.fixture
def spec(spec_path):
    return load_spec(spec_path)


@pytest.fixture
def tl(spec):
    return T.build(spec, diagrams=DIAGRAMS)


def test_segments_are_contiguous(tl):
    assert tl.segments[0].start == 0
    for a, b in zip(tl.segments, tl.segments[1:]):
        assert a.end == pytest.approx(b.start)
    assert tl.segments[-1].end == pytest.approx(tl.total)


def test_beats_contiguous_inside_segments(tl):
    for seg in (s for s in tl.segments if s.beats):
        assert seg.beats[0].start == pytest.approx(seg.start)
        for a, b in zip(seg.beats, seg.beats[1:]):
            assert a.end == pytest.approx(b.start)
        assert seg.beats[-1].end == pytest.approx(seg.end)


def test_beat_length_follows_measured_durations(spec):
    text = "First the group and the source."
    tl = T.build(spec, {text: 7.0}, DIAGRAMS, measured=True)
    seg = next(s for s in tl.segments if s.kind == "drawio")
    b = seg.beats[0]
    assert b.speech_end - b.speech_start == 7.0
    assert b.end - b.start == pytest.approx(7.0 + spec["beat_gap"])


def test_estimate_uses_wpm(spec):
    spec["wpm"] = 60
    tl = T.build(spec, diagrams=DIAGRAMS)
    s = next(x for x in tl.speech if x.text == "Third.")
    assert s.end - s.start == pytest.approx(1.0 + T.ESTIMATE_PAD)
    assert tl.timing == "estimated"


def test_timing_measured_only_when_every_line_known(spec):
    texts = set(T.spoken_texts(spec))
    full = {t: 1.0 for t in texts}
    assert T.build(spec, full, DIAGRAMS, measured=True).timing == "measured"
    full.pop(next(iter(texts)))
    assert T.build(spec, full, DIAGRAMS, measured=True).timing == "estimated"


def test_reveal_explicit_auto_and_schedule(tl):
    seg = next(s for s in tl.segments if s.kind == "drawio")
    ids = [[r["id"] for r in b.reveal] for b in seg.beats]
    assert ids[0] == ["grp", "a"] and ids[1] == ["b", "e1"]
    assert ids[2] == ["c", "e2"]                      # the auto beat shares the rest
    b = seg.beats[0]
    assert b.reveal[0]["at"] == pytest.approx(b.start)
    assert b.reveal[1]["at"] > b.reveal[0]["at"]
    last = b.reveal[-1]
    assert last["at"] + last["dur"] <= b.speech_end


def test_hidden_and_unknown_reported():
    beats = [{"reveal": ["a", "zz"]}, {"reveal": "none"}]
    plan, unknown, hidden = T.allocate_reveals(beats, ["a", "b", "c"])
    assert plan == [["a"], []] and unknown == ["zz"] and hidden == ["b", "c"]


def test_auto_beats_split_remaining_in_page_order():
    plan, unknown, hidden = T.allocate_reveals(
        [{"reveal": ["c"]}, {"reveal": "auto"}, {}], ["a", "b", "c", "d", "e"])
    assert plan == [["c"], ["a", "b"], ["d", "e"]] and not hidden and not unknown


def test_hidden_warning_text(spec):
    spec["scenes"][0]["beats"][0]["reveal"] = ["a"]
    spec["scenes"][0]["beats"][1]["reveal"] = "none"
    spec["scenes"][0]["beats"][2]["reveal"] = "none"
    tl = T.build(spec, diagrams=DIAGRAMS)
    assert any("never revealed" in w and "grp" in w for w in tl.warnings)


def test_drawio_scene_needs_diagrams(spec):
    with pytest.raises(ValueError):
        T.build(spec)


def test_card_speaks_only_first_beat_with_lead(spec):
    spec["scenes"][4]["beats"] = [{"say": "Only this one."}]
    tl = T.build(spec, {"Only this one.": 3.0}, DIAGRAMS)
    seg = next(s for s in tl.segments if s.role == "statement")
    sp = next(s for s in tl.speech if s.text == "Only this one.")
    assert sp.start == pytest.approx(seg.start + 0.4)
    assert seg.end - seg.start == pytest.approx(0.4 + 3.0 + 1.6)
    assert seg.lines == ["Alpha", "Beta"]
    assert not any(s.role == "chapter" and s.scene == "statement" for s in tl.segments)


def test_checklist_pause_belongs_to_its_card(tl):
    cards = [s for s in tl.segments if s.role == "checklist"]
    assert len(cards) == 1
    c = cards[0]
    sp = next(s for s in tl.speech if s.text == "You need three things.")
    assert c.end - sp.end == pytest.approx(1.6) and c.lines == ["Access", "Schema", "Questions"]
    assert c.bullet == "number" and c.title == "Part 1: what it needs"
    nxt = tl.segments[tl.segments.index(c) + 1]
    assert nxt.start == c.end


def test_chapter_card_shows_subtitle_else_label(tl):
    ch = next(s for s in tl.segments if s.role == "chapter" and s.scene == "flow")
    assert (ch.title, ch.subtitle) == ("The flow", "Repos to a graph")
    ch2 = next(s for s in tl.segments if s.role == "chapter" and s.scene == "pic")
    assert ch2.subtitle == ""


def test_chapters(tl):
    assert [c.id for c in tl.chapters] == ["intro", "flow", "pic", "points", "code",
                                           "statement", "outro"]
    assert tl.chapters[0].start == 0
    for a, b in zip(tl.chapters, tl.chapters[1:]):
        assert a.end == pytest.approx(b.start)
    assert tl.chapters[-1].end == pytest.approx(tl.total)


def test_bullets_mapping(tl):
    seg = next(s for s in tl.segments if s.kind == "bullets")
    assert [b.show for b in seg.beats] == [1, 2, 3]
    assert [b.lit for b in seg.beats] == [0, 1, None]
    assert seg.line_starts[0] == seg.beats[0].start and seg.line_starts[1] == seg.beats[1].start
    assert seg.line_starts[2] == seg.beats[2].start


def test_image_and_code_mapping(spec):
    spec["scenes"][3]["beats"][0]["highlight"] = [[1, 1], [3, 3]]
    tl = T.build(spec, diagrams=DIAGRAMS)
    img = next(s for s in tl.segments if s.kind == "image")
    assert img.beats[0].focus == [0.3, 0.5, 1.8] and img.beats[1].say is None
    assert img.beats[1].end - img.beats[1].start == pytest.approx(1.0 + 0.2 + T.SCENE_TAIL)
    code = next(s for s in tl.segments if s.kind == "code")
    assert code.beats[0].highlight == [[1, 1], [3, 3]]


def test_caption_overrides_and_cues(tl):
    sp = next(s for s in tl.speech if s.text.startswith("Then the graph"))
    assert sp.caption == "Then the graph and the edge."
    assert tl.cues and all(a.end <= b.start + 1e-9 for a, b in zip(tl.cues, tl.cues[1:]))


def test_silent_beat_has_no_speech(tl):
    assert len(tl.speech) == len(T.spoken_texts(load_spec_fixture()))


def load_spec_fixture():
    from conftest import FIXTURES
    return load_spec(FIXTURES / "spec.json")


def test_json_contract(tl):
    d = json.loads(tl.to_json())
    assert d["version"] == 1 and d["timing"] == "estimated"
    assert d["video"] == {"width": 320, "height": 180, "fps": 6, "theme": "dark"}
    assert {"segments", "speech", "cues", "chapters", "warnings", "total"} <= set(d)
    seg = next(s for s in d["segments"] if s["kind"] == "drawio")
    assert {"start", "end", "scene", "label", "title", "badge", "beats", "hidden"} <= set(seg)
    assert d["chapters"][1]["id"] == "flow"


def test_chapters_json(tl):
    d = json.loads(T.chapters_json(tl, "v.mp4"))
    assert d["video"] == "v.mp4" and d["timing"] == "estimated"
    assert set(d["chapters"][0]) == {"id", "title", "start", "end"}


def test_segment_at(tl):
    for i, s in enumerate(tl.segments):
        assert tl.segment_at(s.start) == i
        assert tl.segment_at((s.start + s.end) / 2) == i
    assert tl.segment_at(tl.total + 5) == len(tl.segments) - 1


def test_no_intro_no_outro(spec):
    for k in ("title", "subtitle", "intro_narration", "outro_narration", "outro"):
        spec.pop(k, None)
    tl = T.build(spec, diagrams=DIAGRAMS)
    assert [c.id for c in tl.chapters][0] == "flow" and tl.chapters[0].start == 0
    assert tl.segments[-1].scene == "statement"


# ---------------------------------------------------------------- html play mapping
SPANS = [(0, 2), (2, 5), (5, 9)]


def test_play_no_play_anywhere_spans_the_scene():
    r = T.resolve_play(SPANS, [None] * 3, 6.0, (0, 9))
    assert r == [[0, 1.3333], [1.3333, 3.3333], [3.3333, 6.0]]


def test_play_unknown_duration_gives_none():
    assert T.resolve_play(SPANS, [None] * 3, None, (0, 9)) == [None] * 3


def test_play_explicit_and_continue_at_normal_speed():
    r = T.resolve_play(SPANS, [[1, 3], None, [0, 1]], 100)
    assert r == [[1, 3], [3, 6], [0, 1]]


def test_play_continue_clamped_to_duration():
    assert T.resolve_play(SPANS, [[0, 3], None, None], 4) == [[0, 3], [3, 4], [4, 4]]


def test_play_first_beat_without_play_starts_at_zero():
    assert T.resolve_play(SPANS, [None, [2, 3], None], 50)[0] == [0, 2]


def test_play_at_is_linear_in_beat():
    b = T.Beat(10, 14, play=[2, 6])
    assert T.play_at(b, 12) == 4 and T.play_at(b, 99) == 6 and T.play_at(b, 0) == 2


def test_html_scene_in_timeline(spec, work):
    spec["scenes"][1]["source"] = {"type": "html", "file": "anim.html", "path": str(work / "anim.html")}
    spec["scenes"][1]["beats"] = [{"say": "Watch."}, {"say": "More.", "play": [1, 2]}]
    seg = next(s for s in T.build(spec, diagrams=DIAGRAMS, html_durations={"pic": 4}).segments
               if s.kind == "html")
    assert seg.beats[1].play == [1.0, 2.0] and seg.beats[0].play == [0.0, pytest.approx(seg.beats[0].end - seg.beats[0].start, abs=1e-3)]
    seg2 = next(s for s in T.build(spec, diagrams=DIAGRAMS).segments if s.kind == "html")
    assert seg2.beats[1].play == [1.0, 2.0]


def test_play_past_the_animation_end_warns_and_clamps(spec, work):
    spec["scenes"][1]["source"] = {"type": "html", "file": "anim.html", "path": str(work / "anim.html")}
    spec["scenes"][1]["beats"] = [{"say": "Watch.", "play": [0, 5]}, {"say": "More."}]
    tl = T.build(spec, diagrams=DIAGRAMS, html_durations={"pic": 4})
    seg = next(s for s in tl.segments if s.kind == "html")
    assert seg.beats[0].play == [0.0, 4.0] and seg.beats[1].play[1] == 4.0
    assert any("scene 'pic', beat 1" in w and "ends after the animation's 4 s" in w
               for w in tl.warnings)
    assert not T.build(spec, diagrams=DIAGRAMS).warnings        # unknown length: no warning


def test_focus_continues_from_the_previous_beat_and_holds():
    B = T.Beat
    beats = [B(0, 4, focus=[0.2, 0.2, 2.0]), B(4, 8, focus=[0.8, 0.8, 3.0]), B(8, 12)]
    assert T.focus_at(beats, 0) == (0.5, 0.5, 1.0)                  # starts on the whole image
    assert T.focus_at(beats, 3.9)[2] == pytest.approx(2.0, abs=0.01)
    x, y, z = T.focus_at(beats, 4.0)
    assert (x, y, z) == pytest.approx((0.2, 0.2, 2.0))              # NOT back at zoom 1
    assert T.focus_at(beats, 6.0) == pytest.approx((0.5, 0.5, 2.5))  # halfway to the next focus
    assert T.focus_at(beats, 9.0) == pytest.approx((0.8, 0.8, 3.0))  # no focus: holds the crop
    assert T.focus_at(beats, 99) == pytest.approx((0.8, 0.8, 3.0))


def test_card_hold_is_honoured(spec):
    spec["scenes"][4]["beats"] = [{"hold": 7.0}]
    tl = T.build(spec, diagrams=DIAGRAMS)
    seg = next(s for s in tl.segments if s.role == "statement")
    assert seg.end - seg.start == pytest.approx(0.4 + 7.0 + 1.6)


def test_mixed_play_with_unknown_duration_leaves_unplayed_beats_null():
    spans = [(0, 2), (2, 4), (4, 6), (6, 8)]
    r = T.resolve_play(spans, [None, [1, 2], None, None], None)
    assert r == [None, [1.0, 2.0], None, None]


def test_timeline_json_has_no_absolute_paths(tl, tmp_path):
    out = tmp_path / "o"
    text = tl.to_json(base=out)
    assert str(tmp_path) not in text and '"file"' not in text
    seg = next(s for s in json.loads(text)["segments"] if s["kind"] == "drawio")
    assert seg["source"]["path"].endswith("flow.drawio") and not seg["source"]["path"].startswith("/")
    assert next(s for s in tl.segments if s.kind == "drawio").source["path"].startswith("/")  # memory


def test_html_scene_without_say_or_hold_warns(spec, work):
    spec["scenes"][1]["source"] = {"type": "html", "file": "anim.html", "path": str(work / "anim.html")}
    spec["scenes"][1]["beats"] = [{"play": [0, 2]}]
    assert any("no beat has 'say' or 'hold'" in w for w in T.build(spec, diagrams=DIAGRAMS).warnings)
    spec["scenes"][1]["beats"] = [{"play": [0, 2], "hold": 3}]
    assert not T.build(spec, diagrams=DIAGRAMS).warnings
