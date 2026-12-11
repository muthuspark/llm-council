export async function openOptions(page) {
  const options = page.locator(".workspace-options");
  if (await options.getAttribute("open") === null) {
    await options.locator(":scope > summary").click();
  }
}
