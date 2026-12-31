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
- `src/pages/suggest.astro` + `src/scripts/suggestion.ts`: the suggestion form.
- `src/components/Sheet.astro` + `src/sheet.css`: the invoice, which is also the editor. One markup, one CSS block per theme.
- `src/components/Field.astro`: one value. A labelled box while editing, plain text in the preview and PDF.
- `src/components/Rail.astro`: theme, colour, currency, language, preview, save. A bottom bar below 1200px, a side rail above.
- `src/tokens.css`: every colour, font and easing. Use these names, not raw values.
- `public/robots.txt`, `sitemap.xml`, `llms.txt`: written by hand. When a feature or page changes, update `llms.txt`, and the date in `t.updated` and `UPDATED` in the page.
- `public/og.jpg`, `og-zh.jpg`: the picture shown when the link is shared, 1200×630.
- `messages/`: page copy. Words printed on the invoice are in `LABELS` in `app.ts`, because the invoice language is separate from the page language.

## Rules

- **The privacy promise is the product.** No analytics, third-party scripts, or server code that receives invoice data. The CSP in `vercel.json` (also written into each page) sets `connect-src 'none'`. Don't loosen it, and keep Vercel Web Analytics and Speed Insights off.
- `/suggest` is the one page that runs on a server. It opens an issue in this repo with `GITHUB_ISSUES_TOKEN` (a fine-grained token, this repo, Issues: read and write; set in Vercel). It must stay free of scripts: that is why it can't read the invoices saved in the browser. `vercel.json` leaves it out because it sets its own CSP.
- The PDF comes from the browser's print dialog. Check theme changes in print preview too, including an invoice longer than one page.
- The CSP blocks inline scripts, `<style>` blocks and `style=""` attributes.

## Colours on the invoice

Use `--accent` for filled areas, `--accent-text` for text and thin lines on white, and `--on-accent` for text on a fill. They are the same colour for the ready-made ones. For a colour someone picks, `readableShades` in `invoice.ts` works out the other two, so a pale colour stays readable.

## Adding a theme

Add its name to `THEMES` in `invoice.ts`, a label in both message files, and a `.sheet[data-theme="..."]` block in `sheet.css`. Most themes only change the variables listed at the top of `.sheet`, which the page and the editing boxes both read; add a `.thumb` in `styles.css` for the picker. Use `em` for every size so screen and paper match. `data-editing` on the sheet switches on the boxes, which stack when the sheet is narrower than 720px. The preview and PDF are always the A4 page.
