# Mycoto room sprites — cleaned

Same artwork as the approved v3 pack, with two fixes:

- Every pixel is now either fully solid or fully transparent. Before, almost every pixel was 1–3% see-through, and there was a faint haze of nearly invisible pixels around each object.
- 64 stray specks left over from background removal were removed.

Colors, shapes, positions and sizes are unchanged. `layout.json` has updated tight crop boxes for `sprites/`; `aligned-layers/` still go at (0, 0) on the 1774 × 887 canvas.

Not changed, on purpose: the art isn't on an exact pixel grid (block sizes vary from about 6 to 10 screen pixels), so snapping it to a grid or reducing its colors would distort it. Display it with smooth scaling, not nearest-neighbor.
