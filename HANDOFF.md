# Handoff: seaside round 1b (new layout, blockout)

Branch: `claude/seaside` (not merged into main; no PR).

## What changed
- Village and workshop untouched. Only the seaside stop changed; no animation yet.
- **Station** moved up about 19 units and left (open end about (-36,+6)), same shape. Track bend reworked to climb in smoothly from the left. Quieter: dim windows, no wall washes, small soft ground pools. Roof and vent sit inside the safe area.
- **Cliffs** along the coast from the upper right off the top edge: layered grey-brown rock, ragged outline, snow caps, pines, boulders, pale surf ring. Lighthouse stays on its point against open sea.
- **Cove and jetty** (lower right): shore pulled in; timber jetty on posts, 8 wide, 36 long, T head. Two seated fishermen, two moored rowing boats, barrels, crates, pots, drying rack, hung net, lanterns at both ends.
- **Town**: five buildings (log cabin, blue boathouse, red shanty with lean-to, ochre shack, one stilt hut), all smaller than the station, with trodden paths. Pines thinned round it.
- SCOPE.md: seaside layout replaced; water movement, beam, foam and boat bobbing noted as still to come.

## Checked
- Colour screenshots in `handoff/seaside-*`: day, dusk, night, wide day, CRT day and night (plus squeezed 4:3), entry and exit sheets.
- Hidden turnaround: pixel comparison with and without the train, 0 differing pixels in normal and CRT.
- Seaside stop 24 draw calls, about 170k triangles; shader programs stay 14, point lights 4. Heap level across six alternating trips; no console errors.

## Not checked
- Real CRT hardware and real-time frame rate.
- A full drift cycle at the station roof's top.
- Water movement, beam, foam, bobbing (round 2).

## Questions for the owner
1. Jetty and town read as the focus but are small in frame, with plenty of empty snow on the left. Enlarge the huts, or add a pine frame on the left?
2. Jetty is 36 long (asked about 34). Keep?
3. Are the cliffs the right size (12-16 above the sea)?
