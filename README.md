# Pinnacle

Inventory intelligence and demand forecasting for a multi-brand clothing and
footwear business. Frontend only, running on generated sample data.

## Run

```sh
npm install
npm run dev        # development server
npm run build      # type-check and production build into dist/
npm run preview    # serve the production build
npm test           # domain rules
```

## Landing page

The site opens on a landing page (`src/landing/`); anything after `#/` is the
app. One 3D block per product in the sample data, rearranged as you scroll.

- **Opening.** A sheet of light scans the room and the towers rise to the height
  of their stock; the products about to run out light up. Hold the button (mouse,
  touch, or Space/Enter) to let twelve weeks pass; the headline and counts follow.
- **Chapters.** The product code narrowing from every product to one; sales as
  height; twelve weeks of forecast; three piles; the order.
- **Under the hood.** Every figure comes from the same data and logic as the app
  (`src/domain/`). `src/landing/story.ts` lays out the blocks, `blockScene.ts`
  draws them (render on demand, idle when nothing moves), `timeline.ts` maps
  scroll to chapters. Reduced motion cuts between states instead of travelling.
- The screen pictures in `public/shots/` are captures of the app and need
  retaking if the screens change.

## Screens

| Screen | What it answers |
|---|---|
| Today | What needs a decision this week |
| Products | What do we sell, and how is each colour and size doing |
| Sales | Which brands, styles, colours and sizes make the money |
| Demand | What will sell next, and how far to trust the forecast |
| Stock | What is running out, what is sitting, what is arriving |
| Buy | What to order for a given budget, and what not to |

The four slots under the header spell out a SKU code (brand, style, colour,
size). Setting any of them filters the whole app. `Ctrl`/`Cmd` + `K` searches.

## Connecting a backend

All data enters through `src/data/repository.ts`:

- `loadRecords()` returns `SkuRecord[]` (see `src/domain/types.ts`): one entry
  per SKU with weekly sales, stock on hand and stock on order.
- `placeOrder(lines)` receives the draft order. The sample version sends nothing
  and only returns a reference number.

Both are synchronous today. A network backend would make them async, and the
callers would need loading and error states.

## Forecast

`src/domain/forecast.ts` is a small in-browser model (seasonal index, current
level, year-on-year trend). It is not a trained service. The Demand screen
shows how far off it was on the last eight weeks, which it was not fitted on.

The design reasoning is in `docs/design.md`.
