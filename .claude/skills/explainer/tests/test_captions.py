import captions as C


def test_cues_respect_limits():
    text = ("This is a long spoken sentence, with clauses that keep going and going, "
            "until it has to be cut into several readable cues for the viewer.")
    cues = C.cues_for(0, 12, text)
    assert len(cues) > 1
    for c in cues:
        lines = c.text.split("\n")
        assert len(lines) <= 2 and all(len(x) <= 42 for x in lines)
    assert cues[0].start == 0 and cues[-1].end == 12


def test_no_overlap_and_contiguous_inside_a_line():
    cues = C.cues_for(5, 9, "One short sentence. Another short sentence here. And a third one!")
    assert all(a.end <= b.start + 1e-9 for a, b in zip(cues, cues[1:]))


def test_time_shared_by_characters():
    cues = C.cues_for(0, 10, "Aaaaaaaaaa. Bbbbbbbbbbbbbbbbbbbb bbbbbbbbbbbbbbbbbbbb bbbbbbbbbbbbbbbbbbbb bbbbb.")
    assert cues[0].end - cues[0].start < cues[1].end - cues[1].start


def test_short_cue_merges_with_neighbour_when_it_fits():
    cues = C.cues_for(0, 1.5, "Yes. We can do it.")
    assert len(cues) == 1 and cues[0].text == "Yes. We can do it."


def test_short_cue_kept_when_merge_would_not_fit():
    long = "x" * 40
    cues = C.cues_for(0, 2.0, f"Ok. {long} {long}")
    assert any(c.text == "Ok." for c in cues)


def test_sentences_not_joined_when_time_allows():
    cues = C.cues_for(0, 20, "First sentence is here. Second sentence is here.")
    assert len(cues) == 2


def test_build_cues_clips_overlap_between_lines():
    cues = C.build_cues([(0, 5, "First line of speech."), (4, 3, "Second line of speech.")])
    assert cues[0].end <= cues[1].start


def test_srt_format():
    out = C.srt([C.Cue(1.0, 2.5, "Hello\nworld"), C.Cue(3661.007, 3662, "Two")])
    assert out == ("1\n00:00:01,000 --> 00:00:02,500\nHello\nworld\n\n"
                   "2\n01:01:01,007 --> 01:01:02,000\nTwo\n")


def test_vtt_escapes_markup():
    out = C.vtt([C.Cue(0, 1, "a <b> & c")])
    assert out.startswith("WEBVTT\n\n00:00:00.000 --> 00:00:01.000\n")
    assert "a &lt;b&gt; &amp; c" in out


def test_long_word_does_not_crash():
    cues = C.cues_for(0, 3, "see " + "u" * 60 + " now")
    assert cues and "u" * 60 in "".join(c.text for c in cues)
