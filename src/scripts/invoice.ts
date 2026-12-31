// The invoice itself: shape, money maths, numbering. No DOM, no storage.

export const TEXT_FIELDS = [
	"number",
	"date",
	"due",
	"fromName",
	"fromDetail",
	"fromReg",
	"toName",
	"toDetail",
	"currency",
	"tax",
	"paid",
	"bank",
	"account",
	"holder",
	"notes",
	"lang",
	"theme",
	"accent",
] as const;
export type TextField = (typeof TEXT_FIELDS)[number];

export interface Item {
	desc: string;
	qty: string;
	rate: string;
}

export type Invoice = Record<TextField, string> & {
	id: string;
	updatedAt: number;
	items: Item[];
	// keys into the image store, "" when unset
	logo: string;
	qr: string;
};

// All of these have two decimal places; formatMoney assumes it, so don't add JPY or KRW here.
export const CURRENCIES = [
	"MYR",
	"SGD",
	"USD",
	"EUR",
	"GBP",
	"AUD",
	"CNY",
	"HKD",
	"THB",
];
export const THEMES = [
	"clean",
	"bold",
	"classic",
	"edge",
	"soft",
	"mono",
	"elegant",
	"poster",
];
export const ACCENTS = ["ink", "amber", "blue", "green", "plum"];
export const LANGS = ["en", "zh"];

/** Someone's own colour, in the form <input type="color"> gives it. */
export const isHex = (s: string) => /^#[0-9a-f]{6}$/.test(s);

const channels = (hex: string) =>
	[1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
/** WCAG relative luminance, 0 (black) to 1 (white). */
function luminance(rgb: number[]) {
	const [r, g, b] = rgb.map((v) => {
		const c = v / 255;
		return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * Any colour can be picked, so a pale one must not make the invoice unreadable.
 * Filled areas keep the exact colour; `text` is darkened until it reads on white,
 * and `darkInk` says whether text on top of the fill should be dark.
 */
export function readableShades(hex: string) {
	let rgb = channels(hex);
	const fill = luminance(rgb);
	// 5.4 on white leaves at least 4.5 on the pale tint behind totals
	while (1.05 / (luminance(rgb) + 0.05) < 5.4)
		rgb = rgb.map((v) => Math.floor(v * 0.96));
	return {
		text: `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`,
		// 0.0105 is the luminance of --color-ink
		darkInk: (fill + 0.05) / (0.0105 + 0.05) > 1.05 / (fill + 0.05),
	};
}

/** "1,200.5" with 2 places -> 120050n. Empty is 0n, anything unreadable is null. */
export function parseDecimal(
	input: string,
	places: number,
	allowNegative = false,
): bigint | null {
	const s = input.trim();
	if (!s) return 0n;
	const m = /^(-?)(\d{1,3}(?:,\d{3})+|\d+)?(?:\.(\d*))?$/.exec(s);
	if (!m) return null;
	const [, sign, whole = "", frac = ""] = m;
	if (!whole && !frac) return null;
	if ((sign && !allowNegative) || frac.length > places) return null;
	const value = BigInt(whole.replaceAll(",", "") + frac.padEnd(places, "0"));
	return sign ? -value : value;
}

// half away from zero, the rounding people expect on an invoice
function divRound(n: bigint, d: bigint) {
	const half = d / 2n;
	return n < 0n ? -((-n + half) / d) : (n + half) / d;
}

export const parseQty = (s: string) => parseDecimal(s, 3);
export const parseRate = (s: string) => parseDecimal(s, 2, true);
export const parseTax = (s: string) => parseDecimal(s, 2);
export const parsePaid = (s: string) => parseDecimal(s, 2);

/** Amount of one line in cents, or null when qty or rate can't be read. */
export function lineAmount({ qty, rate }: Item): bigint | null {
	const q = parseQty(qty);
	const r = parseRate(rate);
	return q === null || r === null ? null : divRound(q * r, 1000n);
}

export function totals(items: Item[], taxRate: string, paid = "") {
	const subtotal = items.reduce((sum, i) => sum + (lineAmount(i) ?? 0n), 0n);
	const tax = divRound(subtotal * (parseTax(taxRate) ?? 0n), 10000n);
	const total = subtotal + tax;
	return { subtotal, tax, total, balance: total - (parsePaid(paid) ?? 0n) };
}

export const currencySymbol = (currency: string) =>
	currency === "MYR" ? "RM" : currency;

export function formatMoney(cents: bigint, currency: string) {
	const digits = (cents < 0n ? -cents : cents).toString().padStart(3, "0");
	const whole = digits.slice(0, -2).replace(/\B(?=(\d{3})+$)/g, ",");
	return `${cents < 0n ? "-" : ""}${currencySymbol(currency)} ${whole}.${digits.slice(-2)}`;
}

/** Local calendar date as YYYY-MM-DD (toISOString would give yesterday before 8am in Malaysia). */
export function today(now = new Date()) {
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function formatDate(iso: string, lang: string) {
	const date = new Date(`${iso}T00:00:00Z`);
	if (!iso || Number.isNaN(date.getTime())) return "";
	return date.toLocaleDateString(lang === "zh" ? "zh-CN" : "en-GB", {
		day: "numeric",
		month: lang === "zh" ? "long" : "short",
		year: "numeric",
		timeZone: "UTC",
	});
}

/** 2026-12-31 -> 20261231, or 20261231-2 when that number is taken. */
export function nextNumber(date: string, taken: Iterable<string>) {
	const used = new Set(taken);
	const base = date.replaceAll("-", "");
	let number = base;
	for (let n = 2; used.has(number); n++) number = `${base}-${n}`;
	return number;
}

/** True when the number was generated from this date, so it may follow a date change. */
export function isAutoNumber(number: string, date: string) {
	const base = date.replaceAll("-", "");
	return (
		number === "" ||
		number === base ||
		(number.startsWith(`${base}-`) &&
			/^\d+$/.test(number.slice(base.length + 1)))
	);
}

// quantity starts at 1, so on its own it does not count as something typed
export const isBlankItem = (i: Item) => !(i.desc.trim() || i.rate.trim());

/** Nothing worth keeping yet: no client and no items. */
export const isBlank = (inv: Invoice) =>
	!inv.toName && !inv.toDetail && inv.items.every(isBlankItem);

const pick = (value: string, allowed: string[]) =>
	allowed.includes(value) ? value : allowed[0];

/** Turn anything (old saves, a hand-edited backup) into a valid invoice, or null. */
export function normalize(raw: unknown): Invoice | null {
	if (!raw || typeof raw !== "object") return null;
	const r = raw as Record<string, unknown>;
	if (typeof r.id !== "string" || !/^[\w-]{1,64}$/.test(r.id)) return null;
	const str = (v: unknown) => (typeof v === "string" ? v : "");
	const text = Object.fromEntries(
		TEXT_FIELDS.map((k) => [k, str(r[k])]),
	) as Record<TextField, string>;
	const items = (Array.isArray(r.items) ? r.items : [])
		.filter((i) => i && typeof i === "object")
		.map((i) => ({ desc: str(i.desc), qty: str(i.qty), rate: str(i.rate) }));
	return {
		...text,
		currency: pick(text.currency, CURRENCIES),
		theme: pick(text.theme, THEMES),
		accent: isHex(text.accent) ? text.accent : pick(text.accent, ACCENTS),
		lang: pick(text.lang, LANGS),
		id: r.id,
		updatedAt: Number.isFinite(r.updatedAt) ? (r.updatedAt as number) : 0,
		items: items.length ? items : [{ desc: "", qty: "1", rate: "" }],
		logo: str(r.logo),
		qr: str(r.qr),
	};
}
