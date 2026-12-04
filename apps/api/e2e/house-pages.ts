import { type Locator, type Page } from "@playwright/test";

// House is one page at every width: its rows (The house's, History's) open
// its pages, and each page has the title bar's back to House.

/** The row on House that opens one of its pages ("to-johns", "to-wall"). */
export function toHousePage(page: Page, row: string): Locator {
  return page.getByTestId("house-screen").getByTestId(row).getByRole("link");
}
