# Pinnacle frontend design

## Why
A shop owner opens Pinnacle to answer one question: what should I buy, and what
should I leave alone? Every screen leads toward that answer.

## Constraints
- Frontend only. No existing Pinnacle code or backend was found (checked
  2026-12-28), so all data is fictional and generated in the browser.
- Every read goes through `src/data/repository.ts`, the one seam a real API
  would replace.

## Approaches considered
| Approach | Trade-off | Verdict |
|---|---|---|
| Sidebar + metric cards + chart library | Fast, familiar, forgettable | Rejected: the brief rules it out |
| Dark "mission control" with glowing 3D | Striking in a screenshot, tiring daily | Rejected |
| Daylight "scale model" with the SKU code as navigation | Custom charts, more work | **Chosen** |

## Ideas that carry the product
1. **The SKU code is the navigation.** A four-slot code (brand, style, colour,
   size) filters every screen at once.
2. **The demand model.** Colour x size grid. Solid block = units that will sell.
   Framed lid = units in stock (the stock line). Orange poking out = shortage. Tall blue glass =
   money sitting still.
3. **Colour only means stock.** Orange running out, grey healthy, blue sitting.
   The only other colour is the products' own.
4. **Every number leads somewhere**, ending at one draft order.

## Tokens
- Ground `#ECEFF2`, surface `#FFFFFF`, ink `#101B2D`
- Short `#E8501A`, heavy `#2F5BD8`, steady `#A7B2C2` (validated for CVD)
- Archivo (width axis: expanded for headlines), Martian Mono for SKU codes only

## Screens
Today, Products, Sales, Demand, Stock, Buy, plus a SKU side panel and a
command palette reachable from anywhere.
