# Map pipeline

`npm run build:maps` writes `src/maps/<id>.json`. The outputs are committed; the app never downloads.

Sources are Natural Earth GeoJSON (public domain), cached in the git-ignored `.cache/maps` and downloaded
when missing. Behind an HTTP proxy, run `NODE_USE_ENV_PROXY=1 npm run build:maps`.

## Steps

1. Group the source polygons by key: `idProperty`, or `key` (used to split large countries along admin-1
   borders). `keep` leaves out far-off specks.
2. Take the keys listed in each territory's `parts`, project them and cut them to `crop`. A projection may
   treat keys differently (insets) and may magnify crowded regions (`warp.ts`).
3. Scale into a frame whose longer side is 1000; drop islands and holes smaller than `minArea`.
4. Merge the parts of each territory, then simplify and smooth the shared arcs, so borders stay gap-free.
   With `dissolve` the merge happens before small pieces are dropped.
5. Neighbours are territories sharing an arc, plus `seaLinks`. The label is the pole of inaccessibility of
   the largest polygon, plus an optional `nudge`.

## Adding a map

Write a `MapConfig` (see `config.ts`), add it to `MAPS` in `build.ts` and in `src/maps/index.ts`, then run the
build and `npm test`. Look at the result: tests check label spacing, not whether names overlap.
`coverage` makes the build fail when a sizeable source country is left out.

A sea link whose ends are more than half the map width apart (World: Alaska to Kamchatka) wraps around the
edge: draw two stubs, one from each label to its nearer side, not a line across the map.

**Crimea (with Sevastopol) belongs to Ukraine on every map.** Natural Earth admin-1 files it under Russia, so
assign `UA-43` and `UA-40` explicitly; `crimea.test.ts` checks this.
