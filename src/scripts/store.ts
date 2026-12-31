// Everything lives in this browser's localStorage. One key per invoice, so two
// open tabs can't overwrite each other's work, and each image is stored once
// however many invoices use it.
// ponytail: localStorage holds ~5 MB, thousands of invoices with a few images; IndexedDB if that ever fills.
import { type Invoice, normalize } from "./invoice";

const INVOICE = "invoice:";
const IMAGE = "image:";
const IMAGE_DATA = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

// Reading never throws: with storage blocked, the tool still works for a one-off PDF.
function read(key: string) {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

function keys(prefix: string) {
	try {
		return Object.keys(localStorage).filter((k) => k.startsWith(prefix));
	} catch {
		return [];
	}
}

function parse(json: string | null): unknown {
	try {
		return JSON.parse(json ?? "null");
	} catch {
		return null;
	}
}

export const invoiceKey = (id: string) => INVOICE + id;

export const loadInvoice = (id: string) =>
	normalize(parse(read(invoiceKey(id))));

/** Newest first. */
export function listInvoices(): Invoice[] {
	return keys(INVOICE)
		.map((k) => normalize(parse(read(k))))
		.filter((i) => i !== null)
		.sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Throws when storage is full or blocked; callers must tell the user. */
export const saveInvoice = (inv: Invoice) =>
	localStorage.setItem(invoiceKey(inv.id), JSON.stringify(inv));

export function deleteInvoice(id: string) {
	localStorage.removeItem(invoiceKey(id));
	const used = new Set(listInvoices().flatMap((i) => [i.logo, i.qr]));
	for (const key of keys(IMAGE)) {
		if (!used.has(key.slice(IMAGE.length))) localStorage.removeItem(key);
	}
}

export const loadImage = (key: string) =>
	key ? (read(IMAGE + key) ?? "") : "";

export async function saveImage(dataUrl: string) {
	const hash = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(dataUrl),
	);
	const key = [...new Uint8Array(hash)]
		.slice(0, 12)
		.map((b) => b.toString(16).padStart(2, "0"))
		.join("");
	localStorage.setItem(IMAGE + key, dataUrl);
	return key;
}

export function createBackup() {
	const invoices = listInvoices();
	const images: Record<string, string> = {};
	for (const key of invoices.flatMap((i) => [i.logo, i.qr])) {
		const data = loadImage(key);
		if (data) images[key] = data;
	}
	return JSON.stringify({
		app: "twlworks-invoice",
		version: 1,
		invoices,
		images,
	});
}

/** Adds a backup to what is here; when both have an invoice, the newer edit wins. */
export async function restoreBackup(json: string) {
	const data = parse(json) as Record<string, unknown> | null;
	if (data?.app !== "twlworks-invoice" || !Array.isArray(data.invoices))
		throw new Error("not a backup");
	const images = (data.images ?? {}) as Record<string, unknown>;
	// re-key by content, so a tampered key can't replace an image already here
	const restoreImage = async (key: string) => {
		const url = Object.hasOwn(images, key) ? images[key] : undefined;
		return typeof url === "string" && IMAGE_DATA.test(url)
			? saveImage(url)
			: "";
	};
	let count = 0;
	for (const raw of data.invoices) {
		const inv = normalize(raw);
		if (!inv) continue;
		const existing = loadInvoice(inv.id);
		if (existing && existing.updatedAt >= inv.updatedAt) continue;
		inv.logo = await restoreImage(inv.logo);
		inv.qr = await restoreImage(inv.qr);
		saveInvoice(inv);
		count++;
	}
	return count;
}
