import Link from "next/link";
import { PageTitle } from "@/components/shared/page-title";

type StateKind = "loading" | "empty" | "error" | "unauthorized" | "notFound" | "disabled" | "success";

const defaults: Record<StateKind, { title: string; message: string; href: string; action: string }> = {
  loading: { title: "Loading", message: "Please wait while we load this page.", href: "/", action: "Go home" },
  empty: { title: "Nothing here yet", message: "There is no information to display.", href: "/", action: "Go home" },
  error: { title: "Something went wrong", message: "Please try again, or return home.", href: "/", action: "Go home" },
  unauthorized: { title: "Access required", message: "You need permission to view this page.", href: "/", action: "Go home" },
  notFound: { title: "Page not found", message: "We could not find the page you requested.", href: "/", action: "Go home" },
  disabled: { title: "Unavailable", message: "This feature is currently unavailable.", href: "/", action: "Go home" },
  success: { title: "Completed", message: "Your action was completed successfully.", href: "/", action: "Go home" },
};

export function PageState({ kind, title, message, href, action }: {
  kind: StateKind; title?: string; message?: string; href?: string; action?: string;
}) {
  const state = defaults[kind];
  return (
    <section role={kind === "error" ? "alert" : "status"} className="max-w-xl space-y-4">
      <PageTitle title={title ?? state.title} />
      <p className="text-slate-700">{message ?? state.message}</p>
      <Link className="inline-block font-semibold text-orange-800 underline" href={href ?? state.href}>
        {action ?? state.action}
      </Link>
    </section>
  );
}
