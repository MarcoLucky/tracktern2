"use client";

import { useCallback, useEffect, useState } from "react";
import { ApiError, apiRequest } from "@/shared/api-client";
import { formatDate, formatDateTime } from "@/shared/date-format";
import type { FileMetadataDto } from "@/shared/files";
import { Alert, Card, EmptyState, StatusBadge } from "@/components/shared/controls";
import { Button, ButtonLink } from "@/components/shared/button";
import { PrivateFileLink } from "@/components/shared/FileUpload";
import { PageTitle } from "@/components/shared/page-title";

type Requirement = {
  id: string;
  title: string;
  instructions: string;
  deadlineAt: string;
  status: "OPEN" | "CLOSED" | "ARCHIVED";
  createdAt: string;
  template: FileMetadataDto | null;
  latestSubmission: { status: "SUBMITTED" | "ACCEPTED" | "NEEDS_REVISION" } | null;
};

type RequirementListResponse = { requirements: Requirement[] };
type RequirementFilter = "all" | "todo" | "submitted" | "accepted";
type RequirementSort = "due-soonest" | "recently-posted";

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
    return { label: "Submitted · awaiting review", variant: "warning" as const };
  }
  if (status === "ARCHIVED") return { label: "Archived", variant: "neutral" as const };
  if (status === "CLOSED" || deadlinePassed) return { label: "Closed", variant: "neutral" as const };
  return { label: "Open", variant: "success" as const };
}

export function InternRequirements({ showPageTitle = true }: { showPageTitle?: boolean } = {}) {
  const [requirements, setRequirements] = useState<Requirement[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<RequirementFilter>("all");
  const [sortBy, setSortBy] = useState<RequirementSort>("due-soonest");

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

  const requirementCounts = {
    all: requirements.length,
    todo: requirements.filter(({ latestSubmission }) => !latestSubmission || latestSubmission.status === "NEEDS_REVISION").length,
    submitted: requirements.filter(({ latestSubmission }) => latestSubmission?.status === "SUBMITTED").length,
    accepted: requirements.filter(({ latestSubmission }) => latestSubmission?.status === "ACCEPTED").length,
  };
  const normalizedSearch = searchQuery.trim().toLocaleLowerCase();
  const visibleRequirements = requirements
    .filter((requirement) => {
      if (activeFilter === "todo") return !requirement.latestSubmission || requirement.latestSubmission.status === "NEEDS_REVISION";
      if (activeFilter === "submitted") return requirement.latestSubmission?.status === "SUBMITTED";
      if (activeFilter === "accepted") return requirement.latestSubmission?.status === "ACCEPTED";
      return true;
    })
    .filter((requirement) => {
      if (!normalizedSearch) return true;
      return [
        requirement.title,
        requirement.instructions,
        requirement.template?.originalName ?? "",
      ].some((value) => value.toLocaleLowerCase().includes(normalizedSearch));
    })
    .sort((first, second) => sortBy === "due-soonest"
      ? Date.parse(first.deadlineAt) - Date.parse(second.deadlineAt)
        || Date.parse(second.createdAt) - Date.parse(first.createdAt)
      : Date.parse(second.createdAt) - Date.parse(first.createdAt));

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
          <div className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <label className="sr-only" htmlFor="requirement-search">Search requirements</label>
              <input
                id="requirement-search"
                type="search"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search requirements"
                className="block min-w-0 w-full flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 shadow-sm placeholder:text-slate-500 focus-visible:border-blue-600 focus-visible:outline-2 focus-visible:outline-blue-600"
              />
              <div className="flex items-center gap-2 sm:shrink-0">
                <label htmlFor="requirement-sort" className="shrink-0 text-sm text-slate-600">Sort by</label>
                <select
                  id="requirement-sort"
                  value={sortBy}
                  onChange={(event) => setSortBy(event.target.value as RequirementSort)}
                  className="min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-950 shadow-sm focus-visible:border-blue-600 focus-visible:outline-2 focus-visible:outline-blue-600"
                >
                  <option value="due-soonest">Due soonest</option>
                  <option value="recently-posted">Newest posted</option>
                </select>
              </div>
            </div>
            <div aria-label="Filter requirements" className="flex flex-wrap gap-2" role="group">
              {([
                ["all", "All"],
                ["todo", "To do"],
                ["submitted", "Submitted"],
                ["accepted", "Accepted"],
              ] as const).map(([filter, label]) => (
                <Button
                  key={filter}
                  type="button"
                  variant={activeFilter === filter ? "primary" : "secondary"}
                  aria-pressed={activeFilter === filter}
                  className="min-h-9 rounded-full px-3 py-1 text-xs shadow-none"
                  onClick={() => setActiveFilter(filter)}
                >
                  {label} {requirementCounts[filter]}
                </Button>
              ))}
            </div>
          </div>

          {visibleRequirements.length === 0 ? (
            <EmptyState title="No matching requirements" description="Try changing your search or status filter." />
          ) : visibleRequirements.map((requirement) => {
            const latest = requirement.latestSubmission;
            const deadlinePassed = Date.now() > Date.parse(requirement.deadlineAt);
            const cardStatus = requirementCardStatus(requirement.status, latest, deadlinePassed);
            const canSubmit = requirement.status === "OPEN"
              && !deadlinePassed
              && (!latest || latest.status === "NEEDS_REVISION");
            const href = `/intern/requirements/${encodeURIComponent(requirement.id)}${showPageTitle ? "" : "?source=classroom"}`;

            return (
              <Card key={requirement.id} className="space-y-4">
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-2">
                    <h2 className="ui-heading-3 min-w-0 flex-1 truncate text-xl leading-6 text-slate-950" title={requirement.title}>{requirement.title}</h2>
                    <span className="hidden shrink-0 xl:inline-flex">
                      <StatusBadge variant={cardStatus.variant}>{cardStatus.label}</StatusBadge>
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] leading-5 text-slate-600">
                    <span className="flex items-center gap-1.5 whitespace-nowrap">
                      <svg aria-hidden="true" className="size-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.7">
                        <rect x="3.5" y="5" width="17" height="16" rx="2" />
                        <path strokeLinecap="round" d="M7.5 3v4M16.5 3v4M3.5 10h17" />
                      </svg>
                      <span><span className="font-medium text-slate-700">Due:</span> {formatDateTime(requirement.deadlineAt)}</span>
                    </span>
                    <span aria-hidden="true" className="hidden h-3.5 border-l border-slate-300 sm:block" />
                    <span className="flex items-center gap-1.5 whitespace-nowrap">
                      <svg aria-hidden="true" className="size-3.5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.7">
                        <rect x="3.5" y="5" width="17" height="16" rx="2" />
                        <path strokeLinecap="round" d="M7.5 3v4M16.5 3v4M3.5 10h17" />
                      </svg>
                      <span><span className="font-medium text-slate-700">Posted:</span> {formatDate(requirement.createdAt)}</span>
                    </span>
                  </div>
                </div>
                <p className="line-clamp-4 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">{requirement.instructions}</p>
                <div className="flex flex-wrap items-center gap-2">
                  <ButtonLink href={href} variant="secondary" className="shrink-0 whitespace-nowrap">
                    {canSubmit ? "Submit" : latest ? "View submission" : "View details"}
                  </ButtonLink>
                  <span className="ml-auto shrink-0 xl:hidden">
                    <StatusBadge variant={cardStatus.variant}>{cardStatus.label}</StatusBadge>
                  </span>
                  {requirement.template && (
                    <PrivateFileLink
                      file={requirement.template}
                      className="inline-flex min-h-10 max-w-full shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 shadow-sm hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
                    >
                      Download template
                    </PrivateFileLink>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}
