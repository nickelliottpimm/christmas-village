# Handoff

Branch: **`claude/workshop`**, pushed, **not merged** (`main` untouched). Round 1b: layout fixes. No animation.

## What changed
1. **Angle.** Hall, sleigh, parcels, deer, elves, pines and tree are now aligned to the world axes like the village houses: two walls and the roof's depth show. The track, platform and plank crossing stay as they were.
2. **Shadows.** The workshop's voxel mesh casts shadows like the village (hall, sleigh, deer, elves, lamps, tree, pines). Cost: **+1 draw call and about 26k triangles** in the shadow pass.
3. **Sleigh.** Thin gold runners curling up at the front, struts under a raised floor (open air between runner and body), high back curling over, sides stepping down to a low front with a scroll, red body with gold only on the rims, a full tan sack with a red tie, lantern at the back.
4. **Reindeer.** Three in a straight line in front of the sleigh, 15 units apart with open snow between, facing away; no lamp or tree near them.
5. **Declutter.** Elves have clear snow round each (11+ units apart). One parcel group by the porch, one in the sleigh, one beside it; none below the track. Lamps: one by the path's end and one at the platform's far end, nothing in front of a window, door, deer or sleigh. Tree stands alone at the right. Striped pole on open snow right of the crossing.
6. **Paths.** Irregular trodden snow in the village road's two colours (ragged 2x2 cells), door to sleigh, door to crossing, crossing to platform.
7. **Night.** Warm strip along the roof's long eave, a warm wash and ground pool and lantern on the sleigh. No new real lights.
8. **Foreground.** Frozen pond and three small pines in the lower third; still sparse.
Hall size and the 20 s stop are unchanged. SCOPE.md updated. `tools/pan-check.js` now covers the workshop; `WS=1 node tools/crt-check.js` puts the CRT check on it.

## Checked
- **Budget** (`tools/workshop-budget.js`, software GL): workshop stop **35 draw calls (34 without shadow pass), 244k triangles**; village **52 (39), 507k**. Round 1 was 34 and 218k.
- **pan-check:** workshop at the stop 0 interior mismatches (day and night), 11 edge-band; arriving (x=630) 1 interior. Other places as last round (0 to 3). `handoff/pan-check.txt`.
- **crt-check on the workshop:** 0 of 76,800 source pixels differ at 1280x720 and 1920x1080; the C key works live.
- **4 trips:** heap 25.8, 26.0, 26.2, 26.1 MB (level); geometries 41, textures 6, programs 14 (no new shader); no console errors.
- Looked at day, dusk, night, arriving, CRT squeezed 4:3 in colour: hall, sleigh, reindeer and elves read in each.

## Not checked
- Not on your TV or machine. **No frame-rate run this round** (last round's was too noisy to compare).
- Stop is still 20 s; I confirmed that in round 1's trace and haven't changed it.
- Reindeer are dark brown and thin at night (no warm light on them); they read as silhouettes.
- The hall roof's snow-and-red stripes weren't checked for shimmer beyond the pan-check.

## Questions for you
- Elves at 4 x 9 voxels read as figures; do you want them bigger for the animation round?
- Is the striped pole on the foreground side of the crossing right, or drop it?
- Reindeer at night: add a faint warm pool under them?

Screenshots in `handoff/` (colour): `before-workshop-*` (round 1) and `workshop-*` (now): day, dusk, night, arriving, CRT stretched and squeezed 4:3.
