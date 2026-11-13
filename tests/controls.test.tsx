import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Button, Checkbox, Input, Select } from "../src/components/shared/controls";

describe("shared controls", () => {
  it("connects labels, hints, and validation messages to fields", () => {
    const markup = renderToStaticMarkup(<Input id="email" label="Email" type="email" hint="Use your school email" error="Enter an email" />);
    expect(markup).toContain('for="email"');
    expect(markup).toContain('aria-invalid="true"');
    expect(markup).toContain('aria-describedby="email-hint email-error"');
    expect(renderToStaticMarkup(<Select id="role" label="Role"><option>Intern</option></Select>)).toContain('for="role"');
    expect(renderToStaticMarkup(<Checkbox id="agree" label="Agree" />)).toContain('for="agree"');
  });

  it("disables a loading button", () => {
    const markup = renderToStaticMarkup(<Button type="submit" loading>Save</Button>);
    expect(markup).toContain("disabled");
    expect(markup).toContain('aria-busy="true"');
  });
});
