# Handoff: Workshop polish

Branch: `claude/seaside` (includes the workshop). Not merged into main.

## What changed
1. **Glows.** Every glow in the workshop scene reworked with three new soft-edged textures on the village's own additive material kind (no new shader program). Cause of the clipped look: the window and door pools were oriented with their bright edge along the wall instead of against it and reached into walls and steps, and the wall washes ended in straight vertical edges. Now:
   - each window: a wall wash that fades sideways and down, and a half-oval pool whose bright edge sits on the wall's foot and fades out over 8 units;
   - the door's pool starts at the foot of the steps, between the door leaves;
   - the roof's warm strip is two strips either side of the porch gable (one long strip was cut by it);
   - the sleigh's floating side plane is removed (its lantern and ground pool stay); the long rectangle under the team is three soft ovals, one per deer; lamp and sleigh pools use the soft disc.
   - Where a glow runs behind a parcel or a door leaf it is hidden by it, as light would be; no glow has a straight edge of its own. The village's glows are unchanged.
2. **Tree.** The small square tree is replaced by the village's market tree: the same geometry and material objects (shared, not copied), bulbs on the village's bulb geometry and material with the same twinkle, star as a warm lit lamp. Lit day, dusk and night. No real light added. It stands right of the door.
3. **No red nose** on the lead reindeer (lamp, matrix update and colour kind removed).
4. **Room for the reindeer.** The team is unchanged (15 apart, even gaps); an extra open-snow ellipse round the middle deer clears the pines, so the whole team reads against open snow. The new tree is well away from the nearest deer.

Also: `tools/workshop-close.js` (close-ups of the front at day, dusk, night), `tools/workshop-shots.js` now makes CRT dusk and the squeezed-to-4:3 versions. SCOPE.md updated (workshop polish; old nose notes marked removed).

## Checked
- Colour screenshots in `handoff/`: `workshop-day/dusk/night`, `workshop-crt-{day,dusk,night}` (stretched and `-squeezed-4x3`), close-ups of the front `workshop-front-{day,dusk,night}`, and the before set as `before-polish-*` (day, dusk, night, front close-ups, CRT day and night squeezed). I looked at day, dusk, night close-ups, and the CRT dusk squeezed image.
- Budget (software GL): workshop stop 38 draw calls (37 without the shadow pass), 235k triangles (was 36 / 243k); village halt 52 / 507k, seaside stop 28 / 121k. Point lights 4, shader programs 14 throughout, six alternating trips: heap 25.1-26.0 MB, level; textures 10 (3 new glow textures, constant); slowest chunk-build step 68-121 ms, as before. Console errors: none.

## Not checked
- Real hardware, a real CRT or TV, real frame rate.
- The seaside station's glows still use the old planes and so may show the same straight edges (round 2 of the seaside). Say if you want the soft ones there now.
- A lead deer in the trip's pan view while arriving: the pines' clearing is cut at its edge, so while the view moves in you will see the new open patch; I looked at the arrival frame only once.

## Questions for the owner
1. Is the tree spot (right of the door, near the lamp) right, or would you rather have it elsewhere?
2. Is the open snow round the team enough, or should it be wider (trees then thin out more on the right of the frame)?
3. Should the seaside's glows get the same soft textures?
