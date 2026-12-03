# Mandala

**Play: https://ryanbrosius.com/Mandala/**

A daily math puzzle you can play by feel. Every point on the seed map (a complex number *c*) grows a different fractal. Drag the glowing seed until your pattern blooms into today's target, then plant it. Three patterns a day, up to 100 points each.

## Modes
- **Daily**: 3 targets for everyone: a chunky one (inside the Mandelbrot set), a lacy one (near its edge) and a dusty one (outside).
- **Hard**: the three-fold world, z³ + c, on the multibrot map.
- **Practice**: random targets with a live match % and a "show difference" view.
- **Archive**: any past day (doesn't change your streak).
- **Create**: pick a seed, a power and a colour palette, then copy a challenge link. The pattern lives in the URL (`?level=`).

Zoom the map with + / − for fine tuning. Arrow keys nudge the seed.

## The math
For each pixel *z*, the shader repeats *z → zᵖ + c* (p = 2 or 3) and colours the pixel by smooth escape time, with an orbit trap for the inner glow. That picture is the **Julia set** of *c*. The seed map is the **Mandelbrot set** (or the multibrot set for p = 3), drawn from the same formula with *z* starting at 0. Nearby seeds grow similar Julia sets, so you can home in by eye or by reasoning about where you are on the map.

## Scoring
The game computes both patterns' smooth escape fields on a 64×64 round grid (on the CPU) and compares them, weighting the bright detail more. A seed 0.002 away scores about 99–100, 0.01 about 95, 0.03 about 90, a random seed under 30. Total out of 300; share text shows a coloured square and a flower per pattern.

Worldwide: your total goes into anonymous score buckets (+1 counters only, no personal data); see the [games hub repo](https://github.com/Ryan-Brosius/webgames).

## Files
- `index.html`, `css/style.css`, `js/game.js` (WebGL shader renderer, scoring, modes)
- `kit/`: copy of the shared daily-game kit. Ads and the stats backend are configured once in `https://ryanbrosius.com/webgames/site-config.js`.
- `media/`: preview image, screenshots and gameplay video.

Fonts: Cormorant Garamond and Outfit (SIL Open Font License) from Google Fonts. All visuals are rendered live in code; everything is original.
