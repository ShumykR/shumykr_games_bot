# Map pipeline

`npm run build:maps` writes `src/maps/<id>.json`. The outputs are committed; the app never downloads.

Sources are Natural Earth GeoJSON (public domain), cached in the git-ignored `.cache/maps` and downloaded
when missing. Behind an HTTP proxy, run `NODE_USE_ENV_PROXY=1 npm run build:maps`.

## Steps

1. Pick the features listed in each territory's `parts` (matched on `idProperty`) and project them.
2. Scale into a frame whose longer side is 1000; drop islands and holes smaller than `minArea`.
3. Merge the parts of each territory, then simplify and smooth the shared arcs, so borders stay gap-free.
4. Neighbours are territories sharing an arc, plus `seaLinks`. The label is the pole of inaccessibility of
   the largest polygon, plus an optional `nudge`.

## Adding a map

Write a `MapConfig` (see `config.ts`), add it to `MAPS` in `build.ts` and in `src/maps/index.ts`, then run the
build and `npm test`. Look at the result: tests check label spacing, not whether names overlap.

The projection is applied point by point, without clipping: a map that crosses the antimeridian or needs
cropping (World, Europe) will need that step added.

**Crimea (with Sevastopol) belongs to Ukraine on every map.** Natural Earth files it under Russia, so select
and assign it explicitly (`UA-43`, `UA-40`).
