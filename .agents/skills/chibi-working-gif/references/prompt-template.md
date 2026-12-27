# 2x2 Working Sprite Sheet Prompt Template

Copy and fill bracketed slots when invoking `image-generator`:

```text
Generate a clean 2x2 (4-frame loop) chibi working animation sprite sheet of the [POSITION/CHARACTER] ([HAIR + ACCESSORIES + EYES + OUTFIT]) from `<ABSOLUTE_REFERENCE_IMAGE_PATH>`.

Art style: EXACT same chunky Q-version chibi style, thick dark-navy outlines (#203170), nose-less cute chibi face, and cel shading as the reference sheet.
Layout: Strict 2x2 equal grid on a PURE SOLID WHITE (#FFFFFF) background with NO grid lines, NO borders, NO text, NO numbers. Each of the 4 cells contains the SAME character at the EXACT SAME head position and size (only hands, [WORKING_PROP], subtle head/hair bounce, and small [SPARKLE_COLOR] sparkles animate smoothly across the 4 frames to form a seamless loop):
- Top-left (Frame 1): [BEAT_1_READY]
- Top-right (Frame 2): [BEAT_2_ACTION]
- Bottom-left (Frame 3): [BEAT_3_PEAK]
- Bottom-right (Frame 4): [BEAT_4_RETURN_TO_1]

Keep comfortable pure white margin around each of the 4 sprites so nothing touches cell edges or adjacent frames. Save to `<ARTIFACT_DIR>/work_sheet_<ID>.png` and reply with the exact saved file path.
```

## Role-to-Prop Presets

| Role archetype | Working prop | Sparkle accent | 4-beat feel |
| :--- | :--- | :--- | :--- |
| Backend / Data | Mini white-blue keyboard | Blue diamonds / glasses glint | Rapid alternating hand taps + slight head bob |
| Market / Finance | Miniature wooden abacus | Golden stars / coin glints | Flicking beads left/right + cheerful pigtail bounce |
| Domain / Pet / Care | Spotted pastel egg | Soft pink hearts | Gentle cradling, patting, happy wiggle |
| Visual / UI / Art | Digital stylus pen | Purple & gold tiny stars | Quick left/right brush strokes + focused puff |
| Perf / Tooling / DevOps | Mini silver wrench | Cyan gears & yellow sparks | Clockwise twist + bouncing ahoge |
| QA / Testing / Audit | Round magnifying glass | Orange & yellow sparkles | Sweeping left-to-right scan + proud lift |
| Lead / Commander | Mini command flag or star baton | Lavender-pink 4-point stars | Cheerful wave + sparkling star shimmer |
