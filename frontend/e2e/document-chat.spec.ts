import { expect, test } from "@playwright/test";

test("register, upload, ask, cite, and delete a document", async ({ page }) => {
  const email = `e2e-${Date.now()}@example.com`;
  await page.goto("/register");
  await page.getByTestId("name").fill("E2E User");
  await page.getByTestId("email").fill(email);
  await page.getByTestId("password").fill("password123");
  await page.getByTestId("register-form").getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/dashboard/);

  await page.goto("/documents");
  await page.getByTestId("upload-input").setInputFiles({
    name: "Employment_Agreement.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("The termination notice period is 30 days written notice."),
  });
  await expect(page.getByTestId("document-status").filter({ hasText: "Indexed" })).toBeVisible({
    timeout: 20_000,
  });

  await page.goto("/chat");
  await page.getByTestId("new-chat").click();
  await page.waitForURL(/\/chat\/.+/);
  const input = page.getByTestId("chat-input");
  await input.fill("What is the termination notice period?", { timeout: 15_000 });
  await expect(input).toHaveValue(/termination/);
  await page.getByTestId("send-message").click();
  const answer = page.getByTestId("assistant-message").last();
  await expect(answer).toContainText("30 days", { timeout: 20_000 });
  await expect(page.getByTestId("citation").first()).toContainText("Employment_Agreement.txt");

  await page.reload();
  await expect(page.getByTestId("assistant-message").last()).toContainText("30 days");

  await page.goto("/documents");
  await page.getByRole("button", { name: /Actions for Employment_Agreement.txt/ }).click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await expect(page.getByText("No documents match")).toBeVisible();

  await page.goBack();
  await page.getByTestId("chat-input").fill("What is the termination notice period?");
  await page.getByTestId("send-message").click();
  await expect(page.getByTestId("assistant-message").last()).toContainText("do not provide enough information", {
    timeout: 20_000,
  });
});
