import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ConfirmDialog, Dialog } from "../src/components/shared/dialog";

describe("shared dialogs", () => {
  it("associates the native dialog with its heading and description", () => {
    const markup = renderToStaticMarkup(
      <Dialog open title="Review record" description="Check the submitted values." onClose={() => {}}>
        <p>Record details</p>
      </Dialog>,
    );
    expect(markup).toContain("<dialog");
    expect(markup).toContain("aria-labelledby=");
    expect(markup).toContain("aria-describedby=");
    expect(markup).toContain("Record details");
  });

  it("labels both confirmation actions and disables cancel while loading", () => {
    const markup = renderToStaticMarkup(
      <ConfirmDialog
        open
        title="Archive classroom?"
        description="Interns will no longer be able to join."
        destructive
        loading
        onConfirm={() => {}}
        onClose={() => {}}
      />,
    );
    expect(markup).toContain("Cancel");
    expect(markup).toContain("Please wait…");
    expect(markup).toContain("disabled");
  });
});
