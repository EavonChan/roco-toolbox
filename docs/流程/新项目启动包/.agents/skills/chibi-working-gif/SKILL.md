---
name: chibi-working-gif
description: >-
  Create transparent Q-version chibi working animations (animated GIF + smooth-alpha WebP)
  for desktop mascot widgets, AI assistant rosters, or new characters. Use when generating
  working-state GIFs/animations for existing helpers, onboarding a new character with both
  static and working sprites, or fixing jitter/halo in chibi sprite sheets.
---

# Chibi Working GIF & Animation Pipeline

End-to-end procedure to turn a character reference into a **head-locked, halo-free transparent working animation** (dual export: smooth 32-bit `.webp` for Electron/web UI + universal `.gif` for chat/docs sharing) and wire it into the whale desktop widget.

## Step 1: Lock Character Spec & Closed-Loop 4-Beat Cycle

Before generating pixels, define these 5 fields per character:
- **Reference image**: existing static avatar or roster sheet (copied to an artifact path the `image-generator` subagent can read).
- **Signature identity**: hair color/style, hairpins/accessories, eyes, collar/outfit.
- **Prop + target pair**: NEVER hold an isolated tool in mid-air. Pair every tool with its visible work target so the action reads instantly at 48px:
  - Stylus/brush -> draws on a visible tilted mini tablet/canvas.
  - Wrench -> grips and turns a visible gear/hex nut.
  - Magnifying glass -> held right up to the eye OR sweeping across a visible code scroll/tiny bug.
  - Keyboard -> both hands actively tapping keys.
- **Seamless closed-loop 4-beat cycle**: Frame 4 MUST physically bridge back into Frame 1 so infinite playback feels natural with zero teleportation:
  - Keep the working prop in the **same hand and same continuous arc/track** across all 4 frames (never teleport left hand <-> right hand).
  - Use a continuous **pendulum or orbital loop**: `F1 (start pose) -> F2 (mid-stroke) -> F3 (peak action / effect) -> F4 (smooth return-arc halfway back to F1)`.
- **Clean facial effects**: Keep sparkles/glints outside the pupils. For "eureka" glasses glint, draw a crisp diagonal white lens sheen + a small star outside the frame edge.

See [`references/prompt-template.md`](references/prompt-template.md) for the battle-tested 2x2 closed-loop prompt template and role-prop presets.

**Done when**: Every target character has a prop+target pair, a seamless F4->F1 closed-loop beat spec, and a readable reference path.

## Step 2: Generate a Single 2x2 Sprite Sheet per Character

Always generate all 4 animation frames inside **one 2x2 square sheet** via `invoke_subagent` (`TypeName: "image-generator"`). Generating frames separately causes face drift and scale jitter; a single 2x2 sheet locks face geometry, outline weight (`#203170`), and palette across all 4 frames.

Batch up to 3 independent characters in parallel subagents. Require:
- Pure solid `#FFFFFF` background with comfortable white margins around every sprite.
- Zero grid lines, borders, frame numbers, or text.
- Identical head size and head position across all 4 cells; animate only hands, working prop, subtle head/hair bounce, and small sparkles.

**Done when**: Every character has a saved 2x2 sprite sheet image in the artifact directory.

## Step 3: Cut Out, Head-Lock & Export Dual Animations

Run the bundled builder script for each generated sheet:

```powershell
python "C:\Users\Sasaki ishiran\.agents\skills\chibi-working-gif\scripts\build_chibi_anim.py" `
  "<artifact_sheet_path>" `
  "<output_dir>\work-slot-<N>" `
  --size 256 --fps 4.5 --check-out "<artifact_dir>\work_slot<N>_check.png"
```

What the script enforces automatically:
1. **Adaptive midpoint split**: locates the cleanest white seam near 50% X/Y so protruding props or ahoge are never sliced.
2. **Outline-safe flood-fill**: removes only outer `#FFFFFF` background + softens 1px anti-aliased fringe, keeping white collars, eyes, and bows intact.
3. **Head-locked alignment**: computes uniform scale from the largest frame and aligns upper-half horizontal centroid + bottom baseline across all 4 frames (eliminates horizontal jitter and scale pulsing).
4. **Dual output**:
   - `work-slot-<N>.webp`: 32-bit alpha animated WebP (zero jagged halo in Electron/Chromium `<img>`).
   - `work-slot-<N>.gif`: universal transparent animated GIF (`disposal=2`, light-card matted edges for QQ/WeChat/Markdown).
   - `work_slot<N>_check.png`: 4-frame QA strip on light card (`#f4f9ff`) + dark checkerboard.

**Done when**: `.webp`, `.gif`, and `_check.png` all exist with non-zero size and zero script errors.

## Step 4: Mandatory Visual QA (Never Ship Blind)

Call `read_file` on every `<artifact_dir>\work_slot<N>_check.png` and verify all 6 checks:
1. All 4 frames depict the exact same character and outfit as the static avatar.
2. No hair, ahoge, ears, or props are clipped at cell edges.
3. Dark-checker bottom row shows zero bright white halo and solid opaque white shirts/eyes.
4. Head size and position stay rock-steady across Frames 1–4.
5. **Action readability**: at 48px thumbnail size, the viewer instantly recognizes what she is working on (prop + target both clear, facial glints don't clutter pupils).
6. **Closed-loop continuity**: Frame 4 flows naturally back into Frame 1 with the prop staying in the same hand/arc (no sudden hand swaps or teleporting objects).

If any check fails:
- White halo or eaten white shirt -> re-run with `--bg-thresh 236` (more conservative) or `--bg-thresh 222` (more aggressive).
- Wrong character, merged frames, or frozen pose -> regenerate that character's 2x2 sheet with tighter cell-margin wording.

**Done when**: Every character's QA strip passes all 5 checks.

## Step 5: Wire Into Whale Desktop & Starter Kit

1. Save `work-slot-<N>.webp` and `work-slot-<N>.gif` into `D:\desk\whale-desktop\assets\`.
2. Add `"workAvatar": "assets/work-slot-<N>.webp"` to each character entry in `D:\desk\whale-desktop\personas.json`.
3. In `renderer.js`, switch the avatar `src` to `w.workAvatar || w.avatar` whenever the worker is `busy` (both workbench card and bubble back), keeping `w.avatar` when idle.
4. Relaunch whale via Windows Scheduled Task `WhaleDesktopLaunch` (after 1.2s sleep post `Stop-Process`), sync updated files + assets into `docs/流程/新项目启动包/tools/whale-desktop/`, and verify `node --check` + `usage.test.mjs`.

**Done when**: Whale relaunches cleanly, busy state shows smooth animation, and starter kit is synced and pushed.
