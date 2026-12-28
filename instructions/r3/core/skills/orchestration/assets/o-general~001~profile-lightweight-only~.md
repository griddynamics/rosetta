
<light_model_tiers>

User selected light efforts. This replaces the tier list in `<model_and_efforts_tiers>`: shift one level up, with +1 reasoning effort (high and xhigh).

Principal: Opus 5.6, GPT 6.2 Sol (large knowledge, expensive)
Strategist: Sonnet 5.6, GPT 6.1 Terra, Grok 4.7, Gemini 4 Neon (medium knowledge)
Tactician: Haiku 5.5, GPT 6 Luna, Gemini 4 Hydrogen, Gemini Helium, Gemini 3.8 Flash, Composer 2.5 (small knowledge, but higher efforts)
Implementer: Haiku 5.5, GPT 6 Luna, Gemini 4 Hydrogen, Gemini Helium, Gemini 3.8 Flash, Composer 2.5 (small knowledge)

The subagents named in `<model_and_efforts_tiers>` keep their tiers; only `planner`, `prompt-engineer` and `requirements-engineer` are Tactician where they run on GPT 6 Luna.

</light_model_tiers>
