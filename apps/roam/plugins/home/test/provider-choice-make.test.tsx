// Home's provider choice (`provider-choice.tsx`) in a page when making a built-in model provider fails after sign-in
// finishes: both the featured card (`BuiltInCard`, OpenRouter) and a common provider row (`CommonRow`, Google) show the
// server's refusal under the card or row (`ErrorLine`), clear it while a retry is out without disturbing other rows,
// and never call `onSignedIn`. A stand-in `SignInPress` hands an unknown attempt straight to `onDone` so the real
// server refuses `Workspace.makeThing` on its own. Kept apart from `provider-choice.test.tsx`, which runs with its own
// test plugin and server.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Workspace } from "@earendil-works/pi-roam/v1";
import type { AttemptId } from "@earendil-works/pi-roam/v1/auth";
import { builtInKindOf } from "@earendil-works/pi-roam/v1/providers";
import { componentPage } from "@earendil-works/pi-roam/v1/testing/component";
import { componentOf } from "@earendil-works/pi-roam/v1/web";
import { SignInPress, type SignInPressProps } from "@earendil-works/pi-roam/v1/web/auth";
import { waitFor } from "@testing-library/dom";
import { ProviderChoice } from "../provider-choice.tsx";

const ATTEMPT = "attempt-1" as AttemptId;
const NO_ATTEMPT = "That attempt to sign in isn't yours, was used, or ran out. Try signing in again.";

/** The sign-in press's place: a press at rest that hands on an attempt nobody finished (the press is Auth's). */
function UnknownSignIn({ onDone, children }: SignInPressProps) {
	return children({
		kind: "rest",
		pending: false,
		options: null,
		start: () => onDone(ATTEMPT),
	});
}

describe("Home's provider choice", () => {
	it("says why under a built-in card or row when making the provider is refused, clearing on retry", async () => {
		const page = await componentPage({
			builtIns: ["things", "mentions", "transcript", "preferences", "providers", "auth"],
			components: [componentOf(SignInPress, UnknownSignIn, { replaces: true })],
			as: "owner",
		});
		let signedIn = 0;
		page.render(
			<ProviderChoice
				models={undefined}
				onSignedIn={() => {
					signedIn++;
				}}
				pi={page.pi}
				radius={undefined}
			/>,
		);
		await page.loaded();

		const openRouterError = () => document.querySelector('[data-provider="openrouter"] + [data-error-line]');
		const googleError = () => {
			const next = page.screen.getByRole("button", { name: "Google" }).closest("li")?.nextElementSibling;
			return next?.hasAttribute("data-error-line") === true ? next : null;
		};

		await page.user.click(await page.screen.findByRole("button", { name: "Sign in with OpenRouter" }));
		await waitFor(() =>
			assert.equal(openRouterError()?.textContent, NO_ATTEMPT, "OpenRouter card shows the server's refusal"),
		);
		assert.ok(googleError() === null, "only OpenRouter shows a refusal");

		await page.user.click(page.screen.getByRole("button", { name: "Google" }));
		await waitFor(() =>
			assert.equal(googleError()?.textContent, NO_ATTEMPT, "Google row shows the server's refusal"),
		);
		assert.equal(openRouterError()?.textContent, NO_ATTEMPT, "OpenRouter keeps its refusal");

		const retry = page.calls.hold(Workspace, "makeThing");
		await page.user.click(page.screen.getByRole("button", { name: "Sign in with OpenRouter" }));
		await retry.made;
		await waitFor(() => assert.ok(openRouterError() === null, "cleared while the retry is out"));
		assert.equal(googleError()?.textContent, NO_ATTEMPT, "Google's refusal untouched");
		retry.release();
		await waitFor(() =>
			assert.equal(openRouterError()?.textContent, NO_ATTEMPT, "OpenRouter shows the refusal again"),
		);
		await page.loaded();

		assert.equal(signedIn, 0, "onSignedIn is never called on a refused make");
		const openRouter = { kind: builtInKindOf("openrouter")?.name, name: "OpenRouter", input: { attempt: ATTEMPT } };
		const google = { kind: builtInKindOf("google")?.name, name: "Google", input: { attempt: ATTEMPT } };
		assert.deepEqual(
			page.calls.log.filter(({ method }) => method === "makeThing").map(({ args }) => args),
			[[openRouter], [google], [openRouter]],
		);
	});
});
