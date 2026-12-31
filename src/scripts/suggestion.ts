// A visitor's suggestion becomes an issue in this site's public repository, posted by the owner's account.
// Runs on the server, for src/pages/suggest.astro only.

const OWNER = "WenLonG12345";
const REPO = `${OWNER}/twlworks-invoice`;
export const MAX_LENGTH = 2000;
// ponytail: one cap for everyone, counted from the repository itself, so a flood can shut the
// form for an hour. Add a Vercel Firewall rate limit per IP if that ever happens.
const MAX_PER_HOUR = 10;

/** No @mention pings anyone, no #123 links an issue, and no HTML hides text. */
const defuse = (text: string) =>
	text.replace(/[@#]/g, "$&\u200b").replace(/</g, "&lt;");

export function toIssue(message: string, lang: string) {
	const lines = message.trim().split(/\r?\n/);
	const first = lines[0];
	return {
		// titles are plain text on GitHub, so nothing needs defusing there
		title: `Suggestion: ${first.length > 70 ? `${first.slice(0, 69)}…` : first}`,
		body: `${lines.map((l) => `> ${defuse(l)}`).join("\n")}\n\n_Sent from the suggestion form (${lang})_`,
		labels: ["enhancement"],
		assignees: [OWNER],
	};
}

async function github(path: string, init?: RequestInit) {
	const res = await fetch(`https://api.github.com/repos/${REPO}/${path}`, {
		...init,
		headers: {
			Accept: "application/vnd.github+json",
			Authorization: `Bearer ${process.env.GITHUB_ISSUES_TOKEN}`,
			"User-Agent": "suggestion-form",
		},
		signal: AbortSignal.timeout(8000),
	});
	if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
	return res.json();
}

/** False when it was not sent; the page then keeps their text. */
export async function sendSuggestion(message: string, lang: string) {
	try {
		if (!process.env.GITHUB_ISSUES_TOKEN)
			throw new Error("GITHUB_ISSUES_TOKEN is not set");
		const since = new Date(Date.now() - 3_600_000).toISOString();
		const recent: { created_at: string }[] = await github(
			`issues?state=all&per_page=${MAX_PER_HOUR}`,
		);
		// newest first, so a full page inside the hour means the cap is reached
		if (recent.filter((i) => i.created_at > since).length >= MAX_PER_HOUR)
			throw new Error("hourly cap reached");
		await github("issues", {
			method: "POST",
			body: JSON.stringify(toIssue(message, lang)),
		});
		return true;
	} catch (err) {
		console.error("Suggestion not sent:", err);
		return false;
	}
}
