import json

import pytest

from spec import ExplainerError, SpecError, load_spec


def errors_of(write, raw):
    with pytest.raises(SpecError) as e:
        load_spec(write(raw))
    return str(e.value)


def test_fixture_spec_loads_and_normalizes(spec_path):
    s = load_spec(spec_path)
    assert s["theme"] == "dark" and s["captions"] is True and s["wpm"] == 150
    flow = s["scenes"][0]["source"]
    assert flow["path"].endswith("flow.drawio")
    assert s["scenes"][3]["source"]["code_lines"] == ["def greet(name):",
                                                       '    message = "hello " + name',
                                                       "    return message"]


def test_version_required(write, raw_spec):
    del raw_spec["version"]
    assert '"version": 1 is required' in errors_of(write, raw_spec)


def test_unknown_top_key_suggests(write, raw_spec):
    raw_spec["beatgap"] = 1
    assert "unknown key 'beatgap' (did you mean 'beat_gap'?)" in errors_of(write, raw_spec)


def test_wrong_type_names_scene_and_beat(write, raw_spec):
    raw_spec["scenes"][1]["beats"][0]["say"] = 5
    msg = errors_of(write, raw_spec)
    assert "scene 2 (pic), beat 1: 'say' must be a string" in msg


def test_key_of_another_source_type(write, raw_spec):
    raw_spec["scenes"][1]["beats"][0]["reveal"] = ["a"]
    assert "key 'reveal' belongs to drawio scenes, not 'image'" in errors_of(write, raw_spec)


def test_missing_file(write, raw_spec):
    raw_spec["scenes"][1]["source"]["file"] = "nope.png"
    assert "scene 2 (pic) source(image): missing file" in errors_of(write, raw_spec)


@pytest.mark.parametrize("bad", ["Has Space", "UP", "", "intro", None])
def test_bad_scene_id(write, raw_spec, bad):
    raw_spec["scenes"][0]["id"] = bad
    assert "scene 1" in errors_of(write, raw_spec)


def test_duplicate_scene_id(write, raw_spec):
    raw_spec["scenes"][1]["id"] = "flow"
    assert "duplicate id (also scene 1)" in errors_of(write, raw_spec)


def test_elevenlabs_in_spec_refused(write, raw_spec):
    raw_spec["tts"] = "elevenlabs"
    assert "only on the command line" in errors_of(write, raw_spec)


def test_hold_with_say_and_caption_without_say(write, raw_spec):
    raw_spec["scenes"][1]["beats"][0]["hold"] = 2
    raw_spec["scenes"][1]["beats"][1]["caption"] = "x"
    msg = errors_of(write, raw_spec)
    assert "beat 1: 'hold' is only for a beat with no 'say'" in msg
    assert "beat 2: 'caption' needs 'say'" in msg


def test_card_with_two_beats(write, raw_spec):
    raw_spec["scenes"][4]["beats"].append({"say": "more"})
    assert "a card speaks its first beat only" in errors_of(write, raw_spec)


def test_beat_value_checks(write, raw_spec):
    raw_spec["scenes"][1]["beats"][0]["focus"] = [2, 0, 1]
    raw_spec["scenes"][2]["beats"][0]["show"] = 9
    raw_spec["scenes"][3]["beats"][0]["highlight"] = [2, 9]
    msg = errors_of(write, raw_spec)
    assert "'focus' must be [x, y, zoom]" in msg
    assert "'show' must be an integer 0..3" in msg
    assert "'highlight' goes past the 3 lines" in msg


def test_code_needs_exactly_one_of_file_lines(write, raw_spec):
    raw_spec["scenes"][3]["source"]["lines"] = ["x"]
    assert "exactly one of 'file' or 'lines'" in errors_of(write, raw_spec)


def test_odd_size_and_bad_theme(write, raw_spec):
    raw_spec["width"] = 321
    raw_spec["theme"] = "blue"
    msg = errors_of(write, raw_spec)
    assert "'width' must be even" in msg and "'theme' must be one of" in msg


def test_html_size_forms(write, raw_spec, work):
    raw_spec["scenes"][1]["source"] = {"type": "html", "file": "anim.html", "size": "800x600"}
    raw_spec["scenes"][1]["beats"][0] = {"say": "x", "play": [0, 2]}
    assert load_spec(write(raw_spec))["scenes"][1]["source"]["type"] == "html"
    raw_spec["scenes"][1]["source"]["size"] = "big"
    assert "'size' must be" in errors_of(write, raw_spec)


def test_all_errors_reported_together(write, raw_spec):
    raw_spec["scenes"][0]["foo"] = 1
    raw_spec["scenes"][1]["beats"][0]["say"] = 5
    msg = errors_of(write, raw_spec)
    assert "scene 1 (flow): unknown key 'foo'" in msg and "scene 2 (pic), beat 1" in msg


def test_not_json_and_missing(work):
    (work / "bad.json").write_text("{nope")
    with pytest.raises(ExplainerError, match="not valid JSON"):
        load_spec(work / "bad.json")
    with pytest.raises(ExplainerError, match="not found"):
        load_spec(work / "absent.json")


def test_absolute_paths_allowed(write, raw_spec, work):
    raw_spec["scenes"][1]["source"]["file"] = str(work / "pic.png")
    assert load_spec(write(raw_spec))["scenes"][1]["source"]["path"] == str((work / "pic.png").resolve())


def test_provider_blocks_validate_and_normalize(write, raw_spec):
    raw_spec["say"] = {"voice": "Samantha", "rate": 180}
    raw_spec["elevenlabs"] = {"voice": "Sarah", "model": "m",
                              "voice_settings": {"stability": 0.3, "speed": 0.98}}
    s = load_spec(write(raw_spec))
    assert s["say"]["rate"] == 180
    assert s["elevenlabs"]["voice_settings"] == {"stability": 0.3, "speed": 0.98}


def test_provider_block_errors(write, raw_spec):
    raw_spec["say"] = {"voice": "-x", "rte": 1}
    raw_spec["elevenlabs"] = {"voice_settings": {"stabilty": 1, "speed": "slow"}, "model": 3}
    msg = errors_of(write, raw_spec)
    assert "spec say: unknown key 'rte' (did you mean 'rate'?)" in msg
    assert "'voice' must not start with '-'" in msg
    assert "unknown key 'stabilty' (did you mean 'stability'?)" in msg
    assert "'model' must be a string" in msg
    assert "'speed' must be a number" in msg


@pytest.mark.parametrize("speed", [0.7, 0.98, 1.2])
def test_speed_in_elevenlabs_range_loads(write, raw_spec, speed):
    raw_spec["elevenlabs"] = {"voice_settings": {"speed": speed}}
    assert load_spec(write(raw_spec))["elevenlabs"]["voice_settings"]["speed"] == speed


@pytest.mark.parametrize("speed, msg", [(5, "'speed' must be <= 1.2, got 5"),
                                        (0.5, "'speed' must be >= 0.7, got 0.5")])
def test_speed_outside_elevenlabs_range_fails(write, raw_spec, speed, msg):
    raw_spec["elevenlabs"] = {"voice_settings": {"speed": speed}}
    assert msg in errors_of(write, raw_spec)


def test_old_flat_voice_keys_are_rejected(write, raw_spec):
    raw_spec["voice"] = "George"
    raw_spec["say_rate"] = 150
    msg = errors_of(write, raw_spec)
    assert "unknown key 'voice'" in msg and "unknown key 'say_rate'" in msg


def test_parse_size():
    from spec import parse_size
    assert parse_size("640x360") == (640, 360) and parse_size([2, 3]) == (2, 3)
    assert parse_size("0x0") is None and parse_size("0x5") is None and parse_size([0, 5]) is None
    assert parse_size("axb") is None
