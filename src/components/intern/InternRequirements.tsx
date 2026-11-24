"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import { formatDate, formatDateTime } from "@/shared/date-format";
import { Alert, Card, EmptyState, StatusBadge } from "@/components/shared/controls";
import { Button, ButtonLink } from "@/components/shared/button";
import { PageTitle } from "@/components/shared/page-title";

type Requirement = {
  id: string;
  title: string;
  instructions: string;
  deadlineAt: string;
  status: "OPEN" | "CLOSED" | "ARCHIVED";
  createdAt: string;
  latestSubmission: { status: "SUBMITTED" | "ACCEPTED" | "NEEDS_REVISION" } | null;
};

type RequirementListResponse = { requirements: Requirement[] };

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

function requirementCardStatus(
  status: Requirement["status"],
  latest: Requirement["latestSubmission"],
  deadlinePassed: boolean,
) {
  if (latest) {
    if (latest.status === "ACCEPTED") return { label: "Accepted", variant: "success" as const };
    if (latest.status === "NEEDS_REVISION") return { label: "Revision needed", variant: "danger" as const };
    return { label: "Submitted", variant: "warning" as const };
  }
  if (status === "ARCHIVED") return { label: "Archived", variant: "neutral" as const };
  if (status === "CLOSED" || deadlinePassed) return { label: "Closed", variant: "neutral" as const };
  return { label: "Open", variant: "success" as const };
}

export function InternRequirements({ showPageTitle = true }: { showPageTitle?: boolean } = {}) {
  const [requirements, setRequirements] = useState<Requirement[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const loadRequirements = useCallback(async () => {
    setLoadError("");
    try {
      const response = await apiRequest<RequirementListResponse>("/api/v1/intern/requirements");
      setRequirements(response.data.requirements);
    } catch (error) {
      setLoadError(errorMessage(error, "Unable to load requirements. Please try again."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadRequirements(); }, [loadRequirements]);

  return (
    <section>
      {showPageTitle && (
        <PageTitle title="Requirements" description="Review classroom requirements, download templates, and submit your files." />
      )}
      {loading ? (
        <p role="status" className="py-8 text-slate-600">Loading requirements…</p>
      ) : loadError ? (
        <Alert error>
          <p>{loadError}</p>
          <Button className="mt-3" type="button" variant="secondary" onClick={() => { setLoading(true); void loadRequirements(); }}>
            Try again
          </Button>
        </Alert>
      ) : requirements.length === 0 ? (
        <EmptyState title="No requirements available" description="Your Instructor has not posted any requirements for your active classroom." />
      ) : (
        <div className="space-y-4">
          {requirements.map((requirement) => {
            const latest = requirement.latestSubmission;
            const deadlinePassed = Date.now() > Date.parse(requirement.deadlineAt);
            const cardStatus = requirementCardStatus(requirement.status, latest, deadlinePassed);
            const canSubmit = requirement.status === "OPEN"
              && !deadlinePassed
              && (!latest || latest.status === "NEEDS_REVISION");
            const href = `/intern/requirements/${encodeURIComponent(requirement.id)}${showPageTitle ? "" : "?source=classroom"}`;

            return (
              <Card key={requirement.id} className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h2 className="ui-heading-3 min-w-0 text-xl leading-6 break-words text-slate-950">{requirement.title}</h2>
                      <StatusBadge variant={cardStatus.variant}>{cardStatus.label}</StatusBadge>
                    </div>
                    <p className="mt-1 text-sm font-semibold text-slate-950">Due: {formatDateTime(requirement.deadlineAt)}</p>
                  </div>
                  <p className="text-sm text-slate-600">Posted: {formatDate(requirement.createdAt)}</p>
                </div>
                <p className="line-clamp-4 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{requirement.instructions}</p>
                <ButtonLink href={href} variant="secondary">
                  {canSubmit ? "Submit" : latest ? "View submission" : "View details"}
                </ButtonLink>
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}
