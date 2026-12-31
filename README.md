# twlworks-invoice

Free invoice generator for Malaysian freelancers and small businesses. No ads, no account, and invoice data never leaves the browser. Planned home: `https://invoice.twlworks.com`.

Astro (static), Tailwind v4, vanilla TypeScript. English at `/`, Chinese at `/zh`.

```bash
bun install
bun run dev
bun test            # money, numbering, storage and backup
bun run check       # types; also fails when messages/zh.json misses a key
bun run build       # dist/
bun run format:fix  # before committing
```

## Where things are

- `src/scripts/invoice.ts`: invoice shape, money maths (integer cents), numbering. No DOM.
- `src/scripts/store.ts`: localStorage, images, backup and restore.
- `src/scripts/app.ts`: editing, totals, history.
- `src/components/Sheet.astro` + `src/sheet.css`: the invoice, which is also the editor. One markup, one CSS block per theme.
- `src/components/Field.astro`: text edited in place. A span shows, sizes and prints the value; the real input lies on top and appears while focused.
- `messages/`: page copy. Words printed on the invoice are in `LABELS` in `app.ts`, because the invoice language is separate from the page language.

## Rules

- **The privacy promise is the product.** No analytics, third-party scripts, or server code that receives invoice data. The CSP in `vercel.json` (also written into each page) sets `connect-src 'none'`. Don't loosen it, and keep Vercel Web Analytics and Speed Insights off.
- The PDF comes from the browser's print dialog. Check theme changes in print preview too, including an invoice longer than one page.
- The CSP blocks inline scripts, `<style>` blocks and `style=""` attributes.

## Adding a theme

Add its name to `THEMES` in `invoice.ts`, a label in both message files, and a `.sheet[data-theme="..."]` block in `sheet.css`. Use `em` for every size so screen and paper match. Below 700px the sheet reflows for editing on a phone; the PDF stays A4.
