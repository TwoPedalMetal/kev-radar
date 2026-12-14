// Exposure checklist and visitor saved-list flows (D55, D56; ux-spec 1.7, 1.9).
import { test, expect, openRadar, pickVendor, axeViolations } from "./fixtures.mjs";
import { SUPABASE_URL } from "../public/js/config.mjs";
import { wrap } from "./feed.mjs";

const e = (cve, product, extra = {}) => ({
  cveID: cve, vendorProject: "Fortinet", product, vulnerabilityName: `Synthetic ${cve}`,
  dateAdded: "2024-02-09", shortDescription: "Synthetic.", requiredAction: "Apply updates.",
  dueDate: "2024-03-01", knownRansomwareCampaignUse: "Unknown", cwes: [], notes: "", ...extra,
});
// CVE-2024-21762 is named by the real Tier 2 file (SSL-VPN question);
// the other id is not, so it must stay when that question is answered No.
const FEED = wrap([e("CVE-2024-21762", "FortiOS"), e("CVE-2098-0001", "FortiOS")]);

async function reach(page, name) {
  const g = page.getByRole("group", { name });
  for (let i = 0; i < 15 && !(await g.count()); i++) {
    await page.getByRole("button", { name: "Next" }).click();
  }
  await expect(g).toBeVisible();
  return g;
}
async function finish(page) {
  await page.getByRole("button", { name: "Finish now" }).or(page.getByRole("button", { name: "Done" })).first().click();
}

test.describe("exposure checklist (D56)", () => {
  test.beforeEach(async ({ net }) => { net.setFeed({ body: JSON.stringify(FEED) }); });

  test("Tier 1 then lazily loaded Tier 2; No sets aside; Change answer restores", async ({ page }) => {
    const tier2 = page.waitForRequest((r) => /\/data\/exposure\/tier2\/fortinet\.json/.test(r.url()));
    await openRadar(page);
    await pickVendor(page, "Fortinet");
    await expect(page.locator("article.card:visible")).toHaveCount(2);
    await tier2; // fetched after the feed rendered, only for the picked vendor
    await page.getByRole("button", { name: "Start checklist" }).click();
    await expect(page.getByText("Choose an answer, or select Next to skip. Only No sets entries aside.")).toBeVisible();
    await expect(page.getByRole("group", { name: /Do you use Fortinet/ }).or(page.getByText(/^Question 1 of \d+/)).first()).toBeVisible(); // Tier 1 first
    expect(await axeViolations(page), "axe on the checklist").toEqual([]);

    // Phones show one question per screen, 48rem and up shows them all.
    const q = await reach(page, /SSL-VPN/); // a Tier 2 question
    await q.getByRole("radio", { name: "No", exact: true }).check();
    await expect(page.getByText(/1 vulnerability set aside\. 1 remain\./)).toBeVisible();
    await finish(page);

    await expect(page.locator("article.card:visible")).toHaveCount(1);
    const aside = page.locator("details", { hasText: "Set aside by your answers (1)" });
    await aside.locator("summary").click();
    await expect(aside.getByText(/Set aside because you answered No to: .*SSL-VPN/)).toBeVisible();
    await expect(page.getByText(/not affected|you're safe|ignored/i)).toHaveCount(0);

    await aside.getByRole("button", { name: "Change answer" }).click();
    await page.getByRole("group", { name: /SSL-VPN/ }).getByRole("radio", { name: "Yes", exact: true }).check();
    await page.getByRole("button", { name: /^(Done|Next)$/ }).first().click();
    await expect(page.locator("article.card:visible")).toHaveCount(2);
  });

  test("a missing Tier 2 file is skipped without breaking the flow", async ({ page, net }) => {
    net.allowConsoleErrors(); // the 404 is logged by the browser
    await page.route("**/data/exposure/tier2/fortinet.json", (r) => r.fulfill({ status: 404, body: "no" }));
    await openRadar(page);
    await pickVendor(page, "Fortinet");
    await page.getByRole("button", { name: "Start checklist" }).click();
    await expect(page.getByRole("group", { name: /Do you use Fortinet/ })).toBeVisible();
  });
});

test.describe("visitor saved list (D55, P16)", () => {
  const KEYS = () => Object.keys(localStorage).filter((k) => k.startsWith("kevradar."));

  test("nothing stored until Save list; save, reload restores; Delete clears all keys", async ({ page, net }) => {
    net.setFeed({ body: JSON.stringify(FEED) });
    await openRadar(page);
    await pickVendor(page, "Fortinet");
    expect(await page.evaluate(KEYS), "nothing in storage before the visitor opts in").toEqual([]);

    await page.getByRole("button", { name: "Save list" }).click();
    await expect(page.getByText("Save this list in this browser? It stays on this device. Nothing is sent to a server.")).toBeVisible();
    await page.getByRole("button", { name: "Save list" }).last().click();
    await expect(page.getByText("List saved in this browser.")).toBeVisible();
    expect((await page.evaluate(KEYS)).length).toBeGreaterThan(0);
    // The feed itself is never stored.
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }).includes("CVE-2024-21762"))).toBe(false);

    await page.reload();
    await expect(page.getByLabel("Search vendors")).toBeEnabled();
    await expect(page.getByRole("button", { name: "Remove Fortinet" })).toBeVisible();
    await expect(page.getByText("Saved in this browser")).toBeVisible();

    // Finish a checklist so kevradar.lastReviewed.v1 exists, then delete everything.
    await page.getByRole("button", { name: "Start checklist" }).click();
    await finish(page);
    expect(await page.evaluate(() => localStorage.getItem("kevradar.lastReviewed.v1"))).not.toBeNull();

    await page.getByRole("button", { name: "Delete my saved data" }).click();
    await expect(page.getByText("Delete your saved vendors and answers from this browser?")).toBeVisible();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(page.getByText("Saved data deleted from this browser.")).toBeVisible();
    expect(await page.evaluate(KEYS), "every kevradar.* key removed").toEqual([]);

    await page.reload();
    await expect(page.getByLabel("Search vendors")).toBeEnabled();
    await expect(page.getByRole("button", { name: /^Remove / })).toHaveCount(0);
  });

  test("Not now saves nothing", async ({ page, net }) => {
    net.setFeed({ body: JSON.stringify(FEED) });
    await openRadar(page);
    await pickVendor(page, "Fortinet");
    await page.getByRole("button", { name: "Save list" }).click();
    await page.getByRole("button", { name: "Not now" }).click();
    expect(await page.evaluate(KEYS)).toEqual([]);
  });
});

// ---- saved filters (ux-spec 6.3) ----
const LISTS_KEY = "kevradar.savedLists.v1";
const SAVED_WITH = "Saved with: ransomware use confirmed only, added in the last 90 days, sorted by CISA federal due date, latest first.";

test.describe("saved filters (ux-spec 6.3)", () => {
  test.beforeEach(async ({ net }) => { net.setFeed({ body: JSON.stringify(FEED) }); });

  test("save with filters, reload: controls restored and summary shown; edits don't change the summary", async ({ page }) => {
    await openRadar(page);
    await pickVendor(page, "Fortinet");
    await page.locator("#sort").selectOption("dueDate");
    await page.locator("#added").selectOption("90");
    await page.locator("#ransomware-only").check();
    await page.getByRole("button", { name: "Save list" }).click();
    await page.getByRole("button", { name: "Save list" }).last().click();
    await expect(page.getByText("List saved in this browser.")).toBeVisible();
    await expect(page.locator(".saved-panel__filters")).toHaveText(SAVED_WITH);

    await page.locator("#sort").selectOption("newest"); // never saves by itself
    await expect(page.locator(".saved-panel__filters")).toHaveText(SAVED_WITH);

    await page.reload();
    await expect(page.getByRole("button", { name: "Remove Fortinet" })).toBeVisible();
    await expect(page.locator("#sort")).toHaveValue("dueDate");
    await expect(page.locator("#added")).toHaveValue("90");
    await expect(page.locator("#ransomware-only")).toBeChecked();
    await expect(page.locator(".saved-panel__filters")).toHaveText(SAVED_WITH);
    await expect(page.locator("#announce")).toHaveText(
      "Saved list loaded: 1 vendor. Ransomware use confirmed only, added in the last 90 days, sorted by CISA federal due date, latest first.");
    expect(await axeViolations(page)).toEqual([]);
  });

  test("an older saved list without filters restores the defaults", async ({ page }) => {
    await page.addInitScript(([k]) => {
      localStorage.setItem(k, JSON.stringify([{ id: "a1", name: "My list", vendors: ["Fortinet"], answers: {}, updatedAt: 1 }]));
    }, [LISTS_KEY]);
    await openRadar(page);
    await expect(page.getByRole("button", { name: "Remove Fortinet" })).toBeVisible();
    await expect(page.locator("#sort")).toHaveValue("newest");
    await expect(page.locator("#added")).toHaveValue("0");
    await expect(page.locator("#ransomware-only")).not.toBeChecked();
    await expect(page.locator(".saved-panel__filters")).toHaveText("Saved with: no filters, sorted by newest added.");
    await expect(page.getByRole("alert")).toHaveCount(0);
  });

  test("a saved list with invalid filter values falls back to defaults silently", async ({ page }) => {
    await page.addInitScript(([k]) => {
      localStorage.setItem(k, JSON.stringify([{ id: "a1", name: "My list", vendors: ["Fortinet"], answers: {}, updatedAt: 1,
        filters: { sort: "<b>x</b>", addedDays: 7, ransomwareOnly: "yes" } }]));
    }, [LISTS_KEY]);
    await openRadar(page);
    await expect(page.locator("#sort")).toHaveValue("newest");
    await expect(page.locator("#added")).toHaveValue("0");
    await expect(page.locator(".saved-panel__filters")).toHaveText("Saved with: no filters, sorted by newest added.");
  });

  // Signed-in: a stored session plus a fake supabase-js (the fixture's Supabase answer is a 401).
  const KEY = `sb-${new URL(SUPABASE_URL).hostname.split(".")[0]}-auth-token`;
  async function signedIn(page, { migrated }) {
    await page.addInitScript(([k]) => {
      localStorage.setItem(k, JSON.stringify({ access_token: "x.y.z", refresh_token: "r", expires_at: 1, token_type: "bearer", user: { id: "u1", email: "a@example.com" } }));
    }, [KEY]);
    const lib = `window.supabase = { createClient: () => ({
      auth: { getUser: async () => ({ data: { user: { id: "u1", email: "a@example.com" } }, error: null }),
              getSession: async () => ({ data: { session: null }, error: null }),
              onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
        upsert: async (row) => (${migrated ? "{ error: null }" : '"filters" in row ? { error: { code: "PGRST204", message: "Could not find the \'filters\' column of \'saved_stacks\' in the schema cache" } } : { error: null }'}),
      }) }) };`;
    await page.route("**/vendor/supabase-js-*/supabase.js", (r) => r.fulfill({ contentType: "text/javascript", body: lib }));
  }

  test("account save without the migration: vendors saved, short note shown, no filter summary", async ({ page }) => {
    await signedIn(page, { migrated: false });
    await openRadar(page);
    await pickVendor(page, "Fortinet");
    const box = page.getByLabel("Save my list to my account");
    await expect(box).toBeVisible();
    await box.uncheck();
    await box.check();
    await expect(page.getByText("List saved to your account.")).toBeVisible();
    await expect(page.getByText("Your filter choices weren't saved to your account yet. Your vendors and answers were.")).toBeVisible();
    await expect(page.locator(".saved-panel__filters")).toHaveCount(0);
    expect(await axeViolations(page)).toEqual([]);
  });

  test("account save with the migration applied shows the summary and no note", async ({ page }) => {
    await signedIn(page, { migrated: true });
    await openRadar(page);
    await pickVendor(page, "Fortinet");
    await page.locator("#ransomware-only").check();
    const box = page.getByLabel("Save my list to my account");
    await box.uncheck();
    await box.check();
    await expect(page.locator(".saved-panel__filters")).toHaveText("Saved with: ransomware use confirmed only, sorted by newest added.");
    await expect(page.getByText("weren't saved to your account")).toHaveCount(0);
    expect(await axeViolations(page)).toEqual([]);
  });
});
