# Handoff: Workshop, window washes removed and a barn

Branch: `claude/seaside` (includes the workshop). Not merged into main. The village and the seaside are untouched.

## What changed
1. **Window wall washes removed.** The soft wash under every workshop window (the `spill()` calls in `opX` and `opZ`) is gone: the log wall under each window is plain at dusk and night. Kept as they were: ground pools under the windows, the door pool, lit panes, roof eave strips, lamp, sleigh and reindeer glows.
2. **Barn above the reindeer team.**
   - Position: local (-29.5, -57.5), about screen (+18, +31) from the stop view's centre. I moved it about 5 units down from your (+18, +36): at +36 the roof's far end rose past the safe area (the peak is now about 46 of 48, about 47 at full drift).
   - Size: 12 x 16 world units, walls 7 high, peak 15; about 19 x 18 screen units. Aligned to the world axes, ridge along z, parallel to the reindeer line; the long wall faces the team.
   - Roof: gambrel, dark slate with snow on top and patches on the risers (mostly snow, slate showing). No red.
   - Walls: weathered grey-brown upright boards (three new palette entries), unlike the hall's logs.
   - Front: 8 wide double door on the long wall, one leaf open on a warm lit pane, a third leaf swung out, one leaf closed. A 4 x 4 hayloft opening with a warm pane in the gable end. Two hay bales by the door.
   - Night: lit doorway, lit hayloft and one soft pool on the snow in front of the door; no wall glow, no new real light, no new shader program.
   - Pines cleared round it (an extra open-snow ellipse) so its outline reads against snow; a short trodden path leads from the door toward the team.
   - Built into the workshop's voxel mesh, disposed with its chunk.
3. SCOPE.md updated (washes removed; barn with its final position and size). New palette entries `barn`, `barn2`, `barn3` in `src/vox.js`.

## Checked
- Colour screenshots in `handoff/`, replacing the old ones: `workshop-day`, `workshop-dusk`, `workshop-night`, `workshop-crt-{day,dusk,night}` (stretched and `-squeezed-4x3`), `workshop-front-{day,dusk,night}` close-ups, `workshop-arriving`. I looked at day, dusk and night (normal), and the CRT day squeezed to 4:3, cropped at 2x round the barn and team. The barn reads as a barn at each; the team still stands against open snow; the washes are gone.
- Budget (software GL): workshop stop 38 draw calls (37 without the shadow pass), 242k triangles (was 38 / 235k: +7k triangles, same calls). Village halt 52 / 507k, seaside stop 28 / 121k, both unchanged. Point lights 4, shader programs 14 over six alternating trips (seaside and workshop); heap 25-26.5 MB, level; no console errors.
- Safe area: the barn's top is about 46 of 48 screen units up (about 47 with the drift's 1 unit), measured from the screenshot.

## Not checked
- Real hardware, a real CRT or TV, frame rate.
- The barn at the drift's extreme corner and at the trip's arrival pan; I did not run a full drift cycle.
- The trodden path is faint against the snow (it reads as a pale streak); I did not tune it.
- Barn at +36 as first asked: not shown, because it breaks the safe area. Say if you would rather shrink the roof and keep +36.

## Questions for the owner
1. Is the barn's size and spot right (it sits about 6 units above the sleigh's front)? Smaller or higher?
2. Do you want the path stronger or removed?
3. Should the seaside's glows get the soft textures too (still open from last round)?
