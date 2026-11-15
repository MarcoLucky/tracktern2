import { PageState } from "@/components/shared/page-state";

export default function Loading() {
  return (
    <main aria-busy="true" className="p-6" id="main-content">
      <PageState kind="loading" />
    </main>
  );
}
