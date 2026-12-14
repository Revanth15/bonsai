import { test, expect } from "@playwright/test";

test("BON-6 E2E: Support link, edit display name, change password, and permanent account deletion warning & flow", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  const ts = Date.now();
  const email = `bon6-e2e-${ts}@example.com`;
  const initialPassword = "initial-password-123";
  const updatedPassword = "updated-password-456";

  // 1. Sign up as a fresh student (Dia 2-step flow -> skip onboarding)
  await page.goto("/");
  await page.locator("#auth-tab-signup").click();
  await page.locator("#auth-email").fill(email);
  await page.locator("#auth-submit").click();
  await page.locator("#auth-password").fill(initialPassword);
  await page.locator("#auth-name").fill("Student Initial");
  await page.locator("#auth-submit").click();
  await page.locator('[data-testid="onboarding-next-btn"]').click();
  await page.locator('[data-testid="onboarding-skip-btn"]').click();
  await expect(page.locator("#account-menu-trigger")).toContainText(
    "Student Initial",
  );

  // Create a document so the account has real workspace files to delete
  await page.evaluate(async () => {
    await fetch("/v1/documents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: "Lecture 1 Notes",
        filename: "lecture-1.html",
        html: "<!doctype html><html><body><h1>Lecture 1</h1></body></html>",
      }),
    });
  });

  // 2. Open Account Menu -> verify Support & feedback link and open Profile settings
  await page.locator("#account-menu-trigger").click();
  const supportLink = page.locator("#account-support-link");
  await expect(supportLink).toBeVisible();
  await expect(supportLink).toContainText("Support & feedback");
  await expect(supportLink).toHaveAttribute(
    "href",
    "https://bonsai.userjot.com/",
  );

  await page.getByRole("menuitem", { name: "Settings" }).click();
  await expect(page.locator("#settings-page")).toBeVisible();

  // 3. Edit display name
  await expect(page.locator("#profile-name-input")).toHaveValue(
    "Student Initial",
  );
  const nameInputBox = await page.locator("#profile-name-input").boundingBox();
  const nameSaveBox = await page.locator("#profile-name-save").boundingBox();
  expect(nameInputBox).not.toBeNull();
  expect(nameSaveBox).not.toBeNull();
  expect(Math.abs(nameInputBox!.height - nameSaveBox!.height)).toBeLessThanOrEqual(1);
  await page.locator("#profile-name-input").fill("Student Updated");
  await page.locator("#profile-name-save").click();
  await expect(
    page.locator("[data-sonner-toast]", { hasText: "Display name updated." }),
  ).toBeVisible();
  await expect(page.locator("#account-menu-trigger")).toContainText(
    "Student Updated",
  );

  // 4. Change password -> sign out -> sign back in with new password
  await page.locator("#current-password-input").fill(initialPassword);
  await page.locator("#new-password-input").fill(updatedPassword);
  await page.locator("#confirm-password-input").fill(updatedPassword);
  await page.locator("#change-password-submit").click();
  await expect(
    page.locator("[data-sonner-toast]", { hasText: "Password updated." }),
  ).toBeVisible();

  await page.locator("#account-menu-trigger").click();
  await page.locator("#sign-out").click();
  await expect(page.locator("#auth-email")).toBeVisible();

  await page.locator("#auth-email").fill(email);
  await page.locator("#auth-password").fill(updatedPassword);
  await page.locator("#auth-submit").click();
  await expect(page.locator("#account-menu-trigger")).toContainText(
    "Student Updated",
  );

  // 5. Open Profile settings -> open confirm dialog, verify warning, and complete account deletion
  await page.locator("#account-menu-trigger").click();
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await expect(page.locator("#delete-account-section")).toBeVisible();

  await page.locator("#open-delete-account-btn").click();
  await expect(page.locator("#delete-account-dialog")).toBeVisible();
  await expect(page.locator("#delete-account-confirm-panel")).toBeVisible();
  await expect(
    page.locator('[data-testid="delete-account-warning"]'),
  ).toContainText("Everything will be permanently deleted");
  await expect(page.locator("#delete-account-submit")).toBeDisabled();

  await page.locator("#delete-account-password").fill(updatedPassword);
  await page.locator("#delete-account-confirm-input").fill("CONFIRM");
  await expect(page.locator("#delete-account-submit")).toBeEnabled();

  await page.locator("#delete-account-submit").click();

  // Lands back on AuthScreen and deleted account can no longer sign in
  await expect(page.locator("#auth-email")).toBeVisible();
  await page.locator("#auth-email").fill(email);
  await page.locator("#auth-password").fill(updatedPassword);
  await page.locator("#auth-submit").click();
  await expect(page.locator("#auth-error")).toBeVisible();

  expect(pageErrors).toEqual([]);
});
