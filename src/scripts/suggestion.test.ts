import { afterEach, expect, test } from "bun:test";
import { sendSuggestion, toIssue } from "./suggestion";

const realFetch = globalThis.fetch;
const realError = console.error;
afterEach(() => {
	globalThis.fetch = realFetch;
	console.error = realError;
	delete process.env.GITHUB_ISSUES_TOKEN;
});

function fakeGitHub(recent: number, status = 200) {
	const posted: unknown[] = [];
	console.error = () => {};
	process.env.GITHUB_ISSUES_TOKEN = "test";
	globalThis.fetch = (async (_url: string, init?: RequestInit) => {
		if (init?.method === "POST") posted.push(JSON.parse(String(init.body)));
		const created_at = new Date().toISOString();
		return Response.json(Array(recent).fill({ created_at }), { status });
	}) as unknown as typeof fetch;
	return posted;
}

test("visitor text can't ping, link or hide anything in the issue", () => {
	const { body } = toIssue("@teo see #1\n<!-- hidden -->", "en");
	expect(body).not.toMatch(/@teo|#1|<!--/);
	expect(body).toStartWith("> ");
	expect(toIssue("x".repeat(500), "en").title.length).toBeLessThan(90);
});

test("sends one issue, and reports failure instead of throwing", async () => {
	const posted = fakeGitHub(0);
	expect(await sendSuggestion("Add a quote number", "en")).toBe(true);
	expect(posted).toMatchObject([{ assignees: ["WenLonG12345"] }]);
	fakeGitHub(0, 401);
	expect(await sendSuggestion("hi", "en")).toBe(false);
	delete process.env.GITHUB_ISSUES_TOKEN;
	expect(await sendSuggestion("hi", "en")).toBe(false);
});

test("stops at ten issues an hour", async () => {
	const posted = fakeGitHub(10);
	expect(await sendSuggestion("hi", "en")).toBe(false);
	expect(posted).toHaveLength(0);
});
