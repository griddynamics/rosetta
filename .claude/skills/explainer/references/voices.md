# Voices

| Provider | What it is | Use |
|---|---|---|
| `none` | no audio; timing estimated from word count; captions still work | every layout pass; a final captioned video when no voice is wanted |
| `say` | macOS speech engine: free, offline, nothing leaves the machine | local voice on macOS; absent on Linux and Windows |
| `elevenlabs` | hosted voice, most natural; receives the narration text, billed per character | only when the person asks, after they hear both facts and agree |

Not on macOS and no consent for the cloud: `none` with captions is a complete result.

The spec may set `tts` to `none` or `say`; settings live per provider (`"say": {voice, rate}`, `"elevenlabs": {voice, model, voice_settings}`), so a cloud voice name never breaks the local fallback. `elevenlabs` is accepted only on the command line (`--tts elevenlabs`); a spec that asks for it is refused. One voice across a series: a change of voice between related videos reads as an accident.

## say

`say -v '?'` lists the voices on the machine; better voices install from System Settings › Accessibility › Spoken Content. `say.voice` picks one, `say.rate` sets words per minute.

Recommended: only Zoe (Premium). Install it from there, then set `say.voice` to its name as `say -v '?'` lists it.

## ElevenLabs

- Key: `$ELEVENLABS_API_KEY`, else `~/.config/elevenlabs/api_key` (owner-only: `chmod 600`; the script warns otherwise). Never in a spec, a log, the chat or a commit.
- Consent: `explainer.py cost SPEC` prints the characters not yet cached, without any call. Show that number with the data notice; the price per character depends on the person's plan. Only `render` with `--tts elevenlabs` calls it (including `--preview` and `--audio-only`): it synthesizes the missing lines and bills them. `plan`, `script` and `still` never call it: they use cached clips and estimate the rest.
- A voice cloned from a real person needs that person's consent; naming a voice is not consent to the cloud step.
- `elevenlabs.voice`: a name the script knows (Sarah is the default; George, Brian, Daniel, Bill, Chris, Rachel, Alice, Lily, Matilda, Jessica, Charlotte) or any voice id of the account.
- `elevenlabs.model`: `eleven_multilingual_v2` (default, best), `eleven_turbo_v2_5` (cheaper, a little flatter), `eleven_flash_v2_5` (fastest, cheapest).
- `elevenlabs.voice_settings`: `stability`, `similarity_boost`, `style`, `use_speaker_boost`, `speed` (0.7–1.2, 1.0 normal, lower is slower). Less stability is livelier but less even; a high `style` turns theatrical, rarely right for teaching.
- Defaults are the recommended values: voice Sarah (`EXAVITQu4vr4xnSDxMaL`), model `eleven_multilingual_v2`, `voice_settings.speed` 0.98.
- Errors: 401 bad or revoked key · 422 unknown voice or model · 429 too many requests, run again (finished clips are kept) · quota message: characters used up.

## Cache

Clips are cached per provider in `$EXPLAINER_TTS_CACHE`, else `~/.cache/explainer-tts/`, keyed by provider, voice, model, settings, rate and text. A re-render is free; an edited sentence is the only one synthesized again; a new voice, model or setting re-synthesizes everything, so settle those before the first narrated render. The cache holds the narration as audio outside the project and never expires: delete it after work on confidential material.
