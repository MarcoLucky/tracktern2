"use client";

import { Button, FormSummary } from "@/components/shared/controls";
import { apiRequest } from "@/shared/api-client";
import { useApiRequest } from "@/shared/use-api-request";

export function LogoutButton() {
  const request = useApiRequest<unknown>();

  async function logout() {
    const result = await request.run(() => apiRequest<{ loggedOut: boolean }>("/api/v1/auth/logout", {
      method: "POST",
      body: {},
    }));
    if (result) window.location.assign("/");
  }

  return (
    <div className="flex flex-col items-stretch gap-3">
      {request.formError && <span className="sr-only" role="alert">{request.formError}</span>}
      <Button className="w-full focus-visible:outline-blue-600 focus-visible:outline-offset-2" loading={request.pending} onClick={logout} type="button" variant="secondary">
        Log out
      </Button>
      {request.formError && <FormSummary message={request.formError} requestId={request.requestId} />}
    </div>
  );
}
