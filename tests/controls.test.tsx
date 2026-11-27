import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  Alert,
  Button,
  Card,
  Checkbox,
  EmptyState,
  ErrorState,
  Input,
  Pagination,
  PasswordInput,
  Select,
  Skeleton,
  StatusBadge,
  Table,
  Textarea,
} from "../src/components/shared/controls";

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

  it("renders labeled textareas, password autocomplete, and readable status text", () => {
    expect(renderToStaticMarkup(<Textarea label="Notes" required />)).toContain("required");
    const passwordMarkup = renderToStaticMarkup(<PasswordInput label="Password" />);
    expect(passwordMarkup).toContain('autoComplete="current-password"');
    expect(passwordMarkup).toContain('aria-label="Show password"');
    expect(passwordMarkup).toContain('aria-pressed="false"');
    expect(renderToStaticMarkup(<StatusBadge variant="warning">Pending review</StatusBadge>)).toContain("Pending review");
  });

  it("uses solid, high-contrast fills for every status badge variant", () => {
    const markup = renderToStaticMarkup(
      <>
        <StatusBadge>Neutral</StatusBadge>
        <StatusBadge variant="info">Info</StatusBadge>
        <StatusBadge variant="success">Success</StatusBadge>
        <StatusBadge variant="warning">Warning</StatusBadge>
        <StatusBadge variant="danger">Danger</StatusBadge>
      </>,
    );
    expect(markup.match(/text-white/g)).toHaveLength(5);
    expect(markup).toContain("bg-slate-700");
    expect(markup).toContain("bg-blue-700");
    expect(markup).toContain("bg-green-700");
    expect(markup).toContain("bg-amber-700");
    expect(markup).toContain("bg-red-700");
    expect(markup).not.toContain("-50");
    expect(markup).not.toContain("-100");
  });

  it("provides responsive table and explicit empty, error, and loading states", () => {
    const markup = renderToStaticMarkup(
      <>
        <Card><Alert error>Unable to save</Alert></Card>
        <Table aria-label="Attendance records"><thead><tr><th scope="col">Date</th></tr></thead></Table>
        <Pagination page={1} pageCount={2} onPageChange={() => {}} />
        <EmptyState title="No records" description="Your records will appear here." />
        <ErrorState retryHref="/retry" />
        <Skeleton />
      </>,
    );
    expect(markup).toContain('aria-label="Attendance records"');
    expect(markup).toContain('role="alert"');
    expect(markup).toContain('role="status"');
    expect(markup).toContain('href="/retry"');
    expect(markup).toContain('aria-label="Next page"');
  });
});
