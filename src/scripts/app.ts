import {
	currencySymbol,
	formatDate,
	formatMoney,
	type Invoice,
	type Item,
	isAutoNumber,
	isBlank,
	isBlankItem,
	isHex,
	lineAmount,
	nextNumber,
	normalize,
	parsePaid,
	parseQty,
	parseRate,
	parseTax,
	readableShades,
	TEXT_FIELDS,
	type TextField,
	today,
	totals,
} from "./invoice";
import * as store from "./store";

// words printed on the invoice, in the invoice's own language (not the page's)
const LABELS = {
	en: {
		invoice: "Invoice",
		billTo: "Bill to",
		date: "Date",
		due: "Due date",
		totalDue: "Total due",
		paid: "Amount paid",
		balanceDue: "Balance due",
		item: "Item",
		qty: "Quantity",
		rate: "Rate",
		amount: "Amount",
		subtotal: "Subtotal",
		tax: "Tax",
		total: "Total",
		payTo: "Pay to",
		notes: "Notes",
	},
	zh: {
		invoice: "发票",
		billTo: "客户",
		date: "日期",
		due: "付款期限",
		totalDue: "应付总额",
		paid: "已付金额",
		balanceDue: "未付余额",
		item: "项目",
		qty: "数量",
		rate: "单价",
		amount: "金额",
		subtotal: "小计",
		tax: "税",
		total: "总计",
		payTo: "付款至",
		notes: "备注",
	},
};

const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
	document.getElementById(id) as T;
const msg = JSON.parse($("messages").textContent ?? "{}") as Record<
	string,
	string
>;
const form = $<HTMLFormElement>("editor");
const sheet = $("sheet");
const itemList = $("items");
const dialog = $<HTMLDialogElement>("history");
const pageTitle = document.title;
// the radio stands for "my own colour"; the picker beside it holds which one
const ownColour = $<HTMLInputElement>("own-colour");
const colourPicker = $<HTMLInputElement>("colour-picker");
type Control = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
// covers radio groups too: RadioNodeList has a readable and writable .value
const control = (name: TextField) => form.elements.namedItem(name) as Control;

let current: Invoice;

/* ---------- creating and opening ---------- */

const numbersInUse = (exceptId = "") =>
	store
		.listInvoices()
		.filter((i) => i.id !== exceptId && !isBlank(i))
		.map((i) => i.number);

/** A fresh invoice that keeps what stays the same from one invoice to the next. */
function createInvoice(from?: Invoice, replacing = ""): Invoice {
	const date = today();
	const inv = normalize({
		lang: document.documentElement.lang.startsWith("zh") ? "zh" : "en",
		tax: "0",
		...from,
		id: crypto.randomUUID(),
		date,
		due: "",
		paid: "",
		number: nextNumber(date, numbersInUse(replacing)),
		toName: "",
		toDetail: "",
		items: [],
	});
	if (!inv) throw new Error("unreachable: id is always valid");
	return inv;
}

function open(inv: Invoice) {
	current = inv;
	setPreview(false);
	try {
		sessionStorage.setItem("current", inv.id);
	} catch {
		// only remembers which invoice this tab had open
	}
	if (isHex(inv.accent)) ownColour.value = colourPicker.value = inv.accent;
	for (const name of TEXT_FIELDS) control(name).value = inv[name];
	itemList.replaceChildren(...inv.items.map(itemRow));
	render();
}

function itemRow(item: Item) {
	const row = $<HTMLTemplateElement>("item-template").content.cloneNode(
		true,
	) as DocumentFragment;
	for (const el of row.querySelectorAll<HTMLInputElement>("[data-item]"))
		el.value = item[el.dataset.item as keyof Item];
	return row.firstElementChild as HTMLElement;
}

/* ---------- form -> invoice -> sheet ---------- */

function readForm() {
	for (const name of TEXT_FIELDS) current[name] = control(name).value;
	current.items = [...itemList.children].map((row) => {
		const get = (key: keyof Item) =>
			row.querySelector<HTMLInputElement>(`[data-item="${key}"]`)?.value ?? "";
		return { desc: get("desc"), qty: get("qty"), rate: get("rate") };
	});
}

/** Flags unreadable numbers and returns the first problem, or "". */
function validate() {
	const problems: string[] = [];
	const check = (input: HTMLInputElement, ok: boolean, message: string) => {
		input.setCustomValidity(ok ? "" : message);
		input.setAttribute("aria-invalid", String(!ok));
		if (!ok) problems.push(message);
	};
	const nothingYet = current.items.every(isBlankItem);
	current.items.forEach((item, n) => {
		const input = (key: keyof Item) =>
			itemList.children[n].querySelector(
				`[data-item="${key}"]`,
			) as HTMLInputElement;
		check(input("qty"), parseQty(item.qty) !== null, msg.badQty);
		check(input("rate"), parseRate(item.rate) !== null, msg.badNumber);
		// a spare empty row is skipped in the PDF, so it must not block saving
		const required = !isBlankItem(item) || (nothingYet && n === 0);
		for (const key of ["desc", "qty", "rate"] as const)
			input(key).required = required;
	});
	const tax = control("tax") as HTMLInputElement;
	check(tax, parseTax(tax.value) !== null, msg.badNumber);
	const paid = control("paid") as HTMLInputElement;
	check(paid, parsePaid(paid.value) !== null, msg.badNumber);
	(control("due") as HTMLInputElement).min = control("date").value;
	return problems[0] ?? "";
}

/** Puts text on the paper. Fields left empty stay on screen as prompts but never print. */
function show(el: HTMLElement, text: string) {
	el.textContent = text;
	el.closest(".f")?.toggleAttribute("data-empty", !text.trim());
}

function paint(accent: string) {
	const own = isHex(accent);
	form.dataset.accent = own ? "own" : accent;
	const shades = own ? readableShades(accent) : null;
	const ink = shades?.darkInk ? "var(--color-ink)" : "var(--color-paper)";
	// an empty value removes the property, which hands back to the stylesheet
	form.style.setProperty("--accent", own ? accent : "");
	form.style.setProperty("--accent-text", shades?.text ?? "");
	form.style.setProperty("--on-accent", shades ? ink : "");
}

function render() {
	const inv = current;
	const lang = inv.lang === "zh" ? "zh" : "en";
	const paid = parsePaid(inv.paid);
	const hasPaid = paid !== 0n;
	const words = LABELS[lang];
	const labels = {
		...words,
		// once something is paid, the headline figure is what is left
		totalDue: hasPaid ? words.balanceDue : words.totalDue,
		currency: currencySymbol(inv.currency),
	};
	const money = (cents: bigint) => formatMoney(cents, inv.currency);
	const sums = totals(inv.items, inv.tax, inv.paid);
	const readable =
		parseTax(inv.tax) !== null &&
		paid !== null &&
		inv.items.every((i) => lineAmount(i) !== null);
	// never show a confident total that leaves out a line we couldn't read
	const sum = (cents: bigint) => (readable ? money(cents) : "?");

	sheet.lang = lang === "zh" ? "zh-Hans" : "en";
	sheet.dataset.theme = inv.theme;
	// on the form, so the theme thumbnails take the colour too
	paint(inv.accent);

	for (const el of sheet.querySelectorAll<HTMLElement>("[data-label]"))
		el.textContent = labels[el.dataset.label as keyof typeof labels];

	const out: Record<string, string> = {
		...Object.fromEntries(TEXT_FIELDS.map((k) => [k, inv[k]])),
		date: formatDate(inv.date, lang),
		due: formatDate(inv.due, lang),
		subtotal: sum(sums.subtotal),
		taxAmount: sum(sums.tax),
		total: sum(sums.total),
		paid: paid === null ? inv.paid : money(paid),
		balance: sum(sums.balance),
	};
	for (const el of sheet.querySelectorAll<HTMLElement>("[data-out]"))
		show(el, out[el.dataset.out as string]);

	const noItems = inv.items.every(isBlankItem);
	inv.items.forEach((item, n) => {
		const row = itemList.children[n];
		const amount = lineAmount(item);
		const rate = parseRate(item.rate);
		const cells: Record<string, string> = {
			desc: item.desc,
			qty: item.qty,
			rate: rate === null || !item.rate.trim() ? item.rate : money(rate),
			amount: amount === null ? "?" : money(amount),
		};
		// the first row stays, or the table is a heading with nothing under it
		row.toggleAttribute(
			"data-empty",
			isBlankItem(item) && !(noItems && n === 0),
		);
		for (const el of row.querySelectorAll<HTMLElement>("[data-item-out]"))
			show(el, cells[el.dataset.itemOut as string]);
	});

	for (const slot of sheet.querySelectorAll<HTMLElement>("[data-image]")) {
		const src = store.loadImage(inv[slot.dataset.image as "logo" | "qr"]);
		const img = slot.querySelector("img") as HTMLImageElement;
		img.hidden = !src;
		if (src) img.src = src;
		else img.removeAttribute("src");
		(slot.querySelector("button") as HTMLElement).hidden = !src;
		slot.toggleAttribute("data-empty", !src);
	}

	const hasTax = parseTax(inv.tax) !== 0n;
	const filled: Record<string, boolean> = {
		due: !!inv.due,
		subtotal: hasTax,
		tax: hasTax,
		paid: hasPaid,
		notes: !!inv.notes.trim(),
		pay: !!(inv.bank || inv.account || inv.holder || inv.qr),
	};
	for (const el of sheet.querySelectorAll<HTMLElement>("[data-section]"))
		el.toggleAttribute("data-empty", !filled[el.dataset.section as string]);

	return validate();
}

function setStatus(text: string, isError = false) {
	const el = $("status");
	el.textContent = text;
	el.toggleAttribute("data-error", isError);
}

function save() {
	current.updatedAt = Date.now();
	try {
		store.saveInvoice(current);
		setStatus(msg.saved);
	} catch {
		setStatus(msg.saveFailed, true);
	}
}

function changed() {
	readForm();
	const problem = render();
	save();
	if (problem) setStatus(problem, true);
}

/* ---------- form events ---------- */

function useOwnColour() {
	ownColour.value = colourPicker.value;
	ownColour.checked = true;
}

// opening the picker already chooses the colour it shows
colourPicker.addEventListener("click", () => {
	useOwnColour();
	changed();
});

form.addEventListener("submit", (e) => e.preventDefault());

form.addEventListener("input", (e) => {
	const el = e.target as HTMLInputElement;
	if (el.type === "file") return;
	if (el === colourPicker) useOwnColour();
	// names wrap on paper but hold no line breaks; checked here so IME input is left alone
	if (el.hasAttribute("data-one-line") && el.value.includes("\n"))
		el.value = el.value.replaceAll("\n", " ");
	if (el.name === "date" && el.value) {
		// the date is part of the number, so keep them together until someone types their own
		const number = control("number");
		if (isAutoNumber(number.value, current.date))
			number.value = nextNumber(el.value, numbersInUse(current.id));
	}
	changed();
});

// the whole date is the target, not only the browser's small calendar icon
form.addEventListener("click", (e) => {
	const el = e.target as HTMLInputElement;
	if (el.type !== "date") return;
	try {
		el.showPicker();
	} catch {
		// older browsers: typing the date still works
	}
});

$("add-item").addEventListener("click", () => {
	const row = itemRow({ desc: "", qty: "1", rate: "" });
	itemList.append(row);
	changed();
	row.querySelector("textarea")?.focus();
});

itemList.addEventListener("click", (e) => {
	const button = (e.target as Element).closest("[data-remove]");
	if (!button) return;
	button.closest("tr")?.remove();
	if (!itemList.children.length)
		itemList.append(itemRow({ desc: "", qty: "1", rate: "" }));
	changed();
	$("add-item").focus();
});

/** Shrinks to fit the storage budget and strips photo metadata such as location. */
async function readImage(file: File) {
	const bitmap = await createImageBitmap(file);
	const scale = Math.min(1, 700 / Math.max(bitmap.width, bitmap.height));
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, Math.round(bitmap.width * scale));
	canvas.height = Math.max(1, Math.round(bitmap.height * scale));
	canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
	return file.type === "image/jpeg"
		? canvas.toDataURL("image/jpeg", 0.9)
		: canvas.toDataURL("image/png");
}

for (const field of form.querySelectorAll<HTMLElement>("[data-image]")) {
	const name = field.dataset.image as "logo" | "qr";
	const input = field.querySelector("input") as HTMLInputElement;
	input.addEventListener("change", async () => {
		const file = input.files?.[0];
		const target = current;
		input.value = "";
		if (!file) return;
		let data: string;
		try {
			data = await readImage(file);
		} catch {
			return setStatus(msg.badImage, true);
		}
		try {
			const key = await store.saveImage(data);
			// another invoice may have been opened while the image was being read
			if (current !== target) return;
			current[name] = key;
			changed();
		} catch {
			setStatus(msg.saveFailed, true);
		}
	});
	field.querySelector("button")?.addEventListener("click", () => {
		current[name] = "";
		changed();
		input.focus();
	});
}

/* ---------- PDF ---------- */

// the browser suggests the page title as the PDF's file name
addEventListener("beforeprint", () => {
	document.title = [current.number, current.toName].filter(Boolean).join(" ");
});
addEventListener("afterprint", () => {
	document.title = pageTitle;
});

/** The preview is the PDF page itself; editing puts the boxes back. */
function setPreview(on: boolean) {
	sheet.toggleAttribute("data-editing", !on);
	const button = $("toggle-preview");
	button.textContent =
		(on ? button.dataset.edit : button.dataset.preview) ?? "";
}

$("toggle-preview").addEventListener("click", () => {
	setPreview(sheet.hasAttribute("data-editing"));
	sheet.scrollIntoView({ block: "nearest" });
});

$("toggle-settings").addEventListener("click", (e) => {
	const open = $("settings").parentElement?.toggleAttribute("data-open");
	(e.currentTarget as HTMLElement).setAttribute("aria-expanded", String(open));
});

$("save-pdf").addEventListener("click", () => {
	if (!form.checkValidity()) {
		// the boxes must be visible for the browser to point at the problem
		setPreview(false);
		form.reportValidity();
		return;
	}
	// asks the browser not to evict our storage; it may say no, hence the backup button
	navigator.storage?.persist?.().catch(() => {});
	document.title = [current.number, current.toName].filter(Boolean).join(" ");
	print();
});

/* ---------- history ---------- */

function renderHistory() {
	const invoices = store.listInvoices().filter((i) => !isBlank(i));
	$("history-empty").hidden = invoices.length > 0;
	$("history-list").replaceChildren(
		...invoices.map((inv) => {
			const li = document.createElement("li");
			li.className = "flex flex-wrap items-center gap-x-4 py-3";
			const text = document.createElement("div");
			text.className = "mr-auto min-w-0 wrap-anywhere";
			const name = document.createElement("p");
			name.className = "font-medium";
			name.textContent = inv.toName || msg.noClient;
			const detail = document.createElement("p");
			detail.className = "text-sm text-warm tabular-nums";
			detail.textContent = [
				inv.number,
				formatDate(
					inv.date,
					document.documentElement.lang.startsWith("zh") ? "zh" : "en",
				),
				formatMoney(totals(inv.items, inv.tax).total, inv.currency),
			].join(" · ");
			text.append(name, detail);
			const action = (label: string, run: () => void) => {
				const b = document.createElement("button");
				b.type = "button";
				b.className = "link text-sm";
				b.textContent = label;
				b.setAttribute("aria-label", `${label}: ${inv.number}`);
				b.addEventListener("click", run);
				return b;
			};
			li.append(
				text,
				action(msg.open, () => {
					open(inv);
					dialog.close();
				}),
				action(msg.duplicate, () => {
					open({
						...createInvoice(inv),
						toName: inv.toName,
						toDetail: inv.toDetail,
						items: inv.items,
					});
					save();
					dialog.close();
				}),
				action(msg.delete, () => {
					if (!confirm(msg.confirmDelete.replace("{n}", inv.number))) return;
					// before deleting: the next invoice inherits your details from this one
					const next =
						inv.id === current.id ? createInvoice(inv, inv.id) : null;
					if (next) {
						open(next);
						save();
					}
					store.deleteInvoice(inv.id);
					renderHistory();
					dialog.querySelector("button")?.focus();
				}),
			);
			return li;
		}),
	);
}

$("open-history").addEventListener("click", () => {
	$("history-status").textContent = "";
	renderHistory();
	dialog.showModal();
});

/* ---------- suggestions ---------- */

// Only opens GitHub with the text filled in; the visitor posts it there, so this page still
// sends nothing. This site's own repo is private, so ideas go to the public one.
const NEW_ISSUE = "https://github.com/WenLonG12345/twlworks-web/issues/new";
const suggestDialog = $<HTMLDialogElement>("suggest");

for (const button of document.querySelectorAll("[data-suggest]"))
	button.addEventListener("click", () => suggestDialog.showModal());

$<HTMLFormElement>("suggest-form").addEventListener("submit", (e) => {
	e.preventDefault();
	const ideaForm = e.currentTarget as HTMLFormElement;
	const idea = String(new FormData(ideaForm).get("idea")).trim();
	const query = new URLSearchParams({
		title: `Invoice idea: ${idea.split("\n")[0].slice(0, 70)}`,
		body: `${idea}\n\n---\n_Submitted from invoice.twlworks.com (${document.documentElement.lang})_`,
	});
	window.open(`${NEW_ISSUE}?${query}`, "_blank", "noopener");
	ideaForm.reset();
	suggestDialog.close();
});

/* ---------- sharing the site (never the invoice) ---------- */

let copiedTimer = 0;
$("share-site").addEventListener("click", async (e) => {
	const button = e.currentTarget as HTMLElement;
	const url = document.querySelector<HTMLLinkElement>("link[rel=canonical]")
		?.href as string;
	// phones have a share menu with WhatsApp in it; on a computer a link is more use
	if (navigator.share && matchMedia("(pointer: coarse)").matches) {
		try {
			return await navigator.share({ title: pageTitle, url });
		} catch (err) {
			if ((err as DOMException).name === "AbortError") return;
		}
	}
	try {
		await navigator.clipboard.writeText(url);
	} catch {
		// copying was blocked: show the link so it can be copied by hand
		prompt(msg.copyLink, url);
		return;
	}
	button.dataset.done = "";
	$("share-status").textContent = msg.linkCopied;
	clearTimeout(copiedTimer);
	copiedTimer = window.setTimeout(() => {
		delete button.dataset.done;
		$("share-status").textContent = "";
	}, 2500);
});

$("new-invoice").addEventListener("click", () => {
	if (!isBlank(current)) {
		open(createInvoice(current));
		save();
	}
	control("toName").focus();
});

$("backup").addEventListener("click", () => {
	const link = document.createElement("a");
	link.href = URL.createObjectURL(
		new Blob([store.createBackup()], { type: "application/json" }),
	);
	link.download = `invoice-backup-${today()}.json`;
	link.click();
	setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
});

$<HTMLInputElement>("restore").addEventListener("change", async (e) => {
	const input = e.target as HTMLInputElement;
	const file = input.files?.[0];
	if (!file) return;
	let result: string;
	try {
		const count = await store.restoreBackup(await file.text());
		result = msg.restored.replace("{n}", String(count));
	} catch (err) {
		result =
			err instanceof DOMException && err.name === "QuotaExceededError"
				? msg.saveFailed
				: msg.badBackup;
	}
	input.value = "";
	$("history-status").textContent = result;
	const latest = store.loadInvoice(current.id);
	if (latest && latest.updatedAt > current.updatedAt) open(latest);
	renderHistory();
});

// the same invoice edited in another tab: show that version instead of overwriting it
window.addEventListener("storage", (e) => {
	if (e.key !== store.invoiceKey(current.id) || !e.newValue) return;
	const latest = store.loadInvoice(current.id);
	if (latest) open(latest);
});

/* ---------- start ---------- */

function lastOpened() {
	try {
		return sessionStorage.getItem("current") ?? "";
	} catch {
		return "";
	}
}

open(
	store.loadInvoice(lastOpened()) ?? store.listInvoices()[0] ?? createInvoice(),
);
