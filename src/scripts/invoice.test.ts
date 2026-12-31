import { beforeEach, expect, test } from "bun:test";
import {
	formatDate,
	formatMoney,
	isAutoNumber,
	isBlank,
	lineAmount,
	nextNumber,
	normalize,
	parseDecimal,
	readableShades,
	today,
	totals,
} from "./invoice";

const line = (qty: string, rate: string) => ({ desc: "x", qty, rate });

test("parses what people type, rejects what is ambiguous", () => {
	expect(parseDecimal("1,200.5", 2)).toBe(120050n);
	expect(parseDecimal("", 2)).toBe(0n);
	expect(parseDecimal(".5", 2)).toBe(50n);
	expect(parseDecimal("80.", 2)).toBe(8000n);
	expect(parseDecimal("-5", 2, true)).toBe(-500n);
	for (const bad of ["-5", "1,20", "80.555", "abc", ".", "1e3", "1.2.3"])
		expect(parseDecimal(bad, 2)).toBeNull();
});

test("totals are exact and round half away from zero", () => {
	expect(totals([line("60", "80")], "0", "1,000")).toEqual({
		subtotal: 480000n,
		tax: 0n,
		total: 480000n,
		balance: 380000n,
	});
	// 1.005 * 100 is 100.49999 in floating point
	expect(lineAmount(line("1.005", "1"))).toBe(101n);
	expect(lineAmount(line("1.005", "-1"))).toBe(-101n);
	expect(lineAmount(line("x", "1"))).toBeNull();
	expect(totals([line("3", "0.10"), line("1", "-0.05")], "8").total).toBe(27n);
});

test("formats money", () => {
	expect(formatMoney(480000n, "MYR")).toBe("RM 4,800.00");
	expect(formatMoney(5n, "SGD")).toBe("SGD 0.05");
	expect(formatMoney(-123456789n, "MYR")).toBe("-RM 1,234,567.89");
});

test("dates and numbers", () => {
	expect(today(new Date(2026, 11, 31, 0, 30))).toBe("2026-12-31");
	expect(formatDate("2026-12-31", "en")).toBe("31 Dec 2026");
	expect(formatDate("2026-12-31", "zh")).toBe("2026年12月31日");
	expect(formatDate("", "en")).toBe("");
	expect(nextNumber("2026-12-31", [])).toBe("20261231");
	expect(nextNumber("2026-12-31", ["20261231", "20261231-2"])).toBe(
		"20261231-3",
	);
	expect(isAutoNumber("20261231-2", "2026-12-31")).toBe(true);
	expect(isAutoNumber("INV-7", "2026-12-31")).toBe(false);
});

test("normalize survives junk", () => {
	expect(normalize(null)).toBeNull();
	expect(normalize({ id: "../x" })).toBeNull();
	const inv = normalize({ id: "a", theme: "nope", items: [null, { qty: 3 }] });
	expect(inv).toMatchObject({
		theme: "clean",
		currency: "MYR",
		items: [{ desc: "", qty: "", rate: "" }],
	});
});

test("a picked colour is kept, and always stays readable", () => {
	expect(normalize({ id: "a", accent: "#ffd400" })?.accent).toBe("#ffd400");
	expect(normalize({ id: "a", accent: "red;}" })?.accent).toBe("ink");
	expect(readableShades("#0a3d91")).toEqual({
		text: "#0a3d91",
		darkInk: false,
	});
	expect(readableShades("#ffd400").darkInk).toBe(true);
	expect(readableShades("#ffd400").text).not.toBe("#ffd400");
	expect(readableShades("#ffffff").text).toMatch(/^#([0-6][0-9a-f])\1\1$/);
});

// just enough localStorage: keys are own enumerable properties, like the real one
beforeEach(() => {
	const proto = {
		getItem(this: Record<string, string>, k: string) {
			return Object.hasOwn(this, k) ? this[k] : null;
		},
		setItem(this: Record<string, string>, k: string, v: string) {
			this[k] = v;
		},
		removeItem(this: Record<string, string>, k: string) {
			delete this[k];
		},
	};
	globalThis.localStorage = Object.create(proto);
});

test("backup round trip, newer edit wins, unused images are dropped", async () => {
	const s = await import("./store");
	const logo = await s.saveImage("data:image/png;base64,AAAA");
	const base = normalize({ id: "a", toName: "Old", updatedAt: 1, logo });
	if (!base) throw new Error("unreachable");
	s.saveInvoice(base);
	const backup = s.createBackup();

	s.saveInvoice({ ...base, toName: "Newer", updatedAt: 2 });
	expect(await s.restoreBackup(backup)).toBe(0);
	expect(s.loadInvoice("a")?.toName).toBe("Newer");

	s.deleteInvoice("a");
	expect(Object.keys(localStorage)).toEqual([]);
	expect(await s.restoreBackup(backup)).toBe(1);
	expect(s.loadImage(s.loadInvoice("a")?.logo ?? "")).toBe(
		"data:image/png;base64,AAAA",
	);
	expect(s.restoreBackup("{}")).rejects.toThrow();
});

test("an untouched invoice is blank, so it never clutters the history", () => {
	const inv = normalize({ id: "a", fromName: "Me" });
	if (!inv) throw new Error("unreachable");
	expect(isBlank(inv)).toBe(true);
	expect(isBlank({ ...inv, toName: "Client" })).toBe(false);
	expect(isBlank({ ...inv, items: [line("1", "80")] })).toBe(false);
});
