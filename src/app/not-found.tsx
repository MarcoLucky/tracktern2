import PublicLayout from "./(public)/layout";
import { PageState } from "@/components/shared/page-state";

export default function NotFound() {
  return (
    <PublicLayout>
      <PageState kind="notFound" />
    </PublicLayout>
  );
}
