# 2x2 Closed-Loop Working Sprite Sheet Prompt Template

Copy and fill bracketed slots when invoking `image-generator`:

```text
Generate a clean 2x2 (4-frame seamless loop) chibi working animation sprite sheet of the [POSITION/CHARACTER] ([HAIR + ACCESSORIES + EYES + OUTFIT]) from `<ABSOLUTE_REFERENCE_IMAGE_PATH>`.

Art style: EXACT same chunky Q-version chibi style, thick dark-navy outlines (#203170), nose-less cute chibi face, and cel shading as the reference sheet.
Layout & loop rules:
- Strict 2x2 equal grid on a PURE SOLID WHITE (#FFFFFF) background with NO grid lines, NO borders, NO text, NO numbers.
- Each of the 4 cells contains the SAME character at the EXACT SAME head position and size.
- CLOSED-LOOP CONTINUITY: Keep [PROP] in the SAME hand and on ONE continuous arc across all 4 frames (never swap hands or teleport objects). Frame 4 must smoothly bridge back into Frame 1 for seamless infinite looping.
- Keep sparkles/glints cleanly outside the eyes/pupils so expressions stay crisp.
- Keep comfortable pure white margin around each of the 4 sprites so nothing touches cell edges or adjacent frames.

4-beat closed loop:
- Top-left (Frame 1 - Start): [BEAT_1_START]
- Top-right (Frame 2 - Action): [BEAT_2_ACTION]
- Bottom-left (Frame 3 - Peak): [BEAT_3_PEAK]
- Bottom-right (Frame 4 - Return to F1): [BEAT_4_RETURN]

Save to `<ARTIFACT_DIR>/work_sheet_<ID>.png` and reply with the exact saved file path.
```

## Closed-Loop Role Presets (Prop + Target Paired)

| Role | Prop + Target Pair | Seamless 4-Beat Loop (`F1 -> F2 -> F3 -> F4 -> F1`) |
| :--- | :--- | :--- |
| **Lead / 小老大** (星星) | Iridescent 4-point star baton (right hand) | F1 baton raised right ready -> F2 sweeps forward leaving soft lavender-gold arc -> F3 4-point star bursts outside right side, cat ears perk -> F4 baton gently glides back up to F1 start |
| **Backend / 后端** (糯糯) | Mini white-blue keyboard + sleek glasses sheen | F1 left hand down / right poised -> F2 right hand down / left up -> F3 crisp diagonal anime white glint across glasses lens + tiny blue eureka star OUTSIDE frame corner -> F4 satisfied tiny smile, left hand descending back into F1 |
| **Market / 集市** (芙芙) | Miniature wooden abacus (both hands) | F1 right hand flicking bead -> F2 left hand flicking bead, pigtails bounce up -> F3 both hands clicking with gold star sparkles -> F4 proud smile settling pigtails back to F1 |
| **Care / 蛋仓** (柔柔) | Spotted pastel egg (cradled in both hands) | F1 cradling egg gently -> F2 soft pat on top, egg tilts right -> F3 happy eyes-closed hug with floating pink hearts -> F4 cradling egg tilting back left into F1 |
| **Visual / 视觉** (月月) | Tilted mini drawing tablet (left hand) + stylus (right hand) | F1 stylus tip poised top-left on tablet -> F2 drawing smooth diagonal stroke across tablet -> F3 stylus taps bottom-right adding a glowing pastel star on screen -> F4 stylus lifts in small arc back to top-left F1 start |
| **Tooling / 提速** (妙妙) | Mini silver wrench (ALWAYS right hand) gripping a visible cyan gear/hex nut | F1 wrench gripped on gear at 10-o'clock -> F2 twisting wrench clockwise to 12-o'clock with tiny yellow spark -> F3 twisting to 2-o'clock, gear clicks & spins with cyan gleam + ahoge pops up -> F4 wrench glides smoothly back to 10-o'clock F1 start |
| **QA / 质检** (奈奈) | Round magnifying glass (ALWAYS right hand) scanning a mini code scroll with a tiny cute bug | F1 magnifying glass held close over left side of scroll -> F2 sweeping smoothly to center of scroll, eyes tracking -> F3 right side of scroll magnifies tiny cute bug with golden eureka sparkle -> F4 happy nod, sweeping glass smoothly back toward left F1 start |
