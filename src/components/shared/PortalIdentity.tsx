"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { apiRequest } from "@/shared/api-client";
import type { AccountProfileDto, AccountRole } from "@/shared/api";

export function PortalIdentity({ role }: { role: "Intern" | "Instructor" }) {
  const expectedRole: AccountRole = role === "Intern" ? "INTERN" : "INSTRUCTOR";
  const [name, setName] = useState("");
  const [profileImageId, setProfileImageId] = useState<string | null>(null);
  const [internCode, setInternCode] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;

    function update(event: Event) {
      const profile = (event as CustomEvent<AccountProfileDto>).detail;
      if (profile?.role === expectedRole) {
        setName(`${profile.firstName} ${profile.lastName}`);
        setProfileImageId(profile.profileImage?.id ?? null);
        setInternCode(profile.role === "INTERN" ? profile.internCode : null);
        setFailed(false);
      }
    }

    window.addEventListener("tracktern:profile-updated", update);
    apiRequest<AccountProfileDto>("/api/v1/auth/me")
      .then(({ data }) => {
        if (active && data.role === expectedRole) {
          setName(`${data.firstName} ${data.lastName}`);
          setProfileImageId(data.profileImage?.id ?? null);
          setInternCode(data.role === "INTERN" ? data.internCode : null);
          setFailed(false);
        } else if (active) {
          setFailed(true);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      window.removeEventListener("tracktern:profile-updated", update);
    };
  }, [expectedRole]);

  const settingsHref = role === "Intern" ? "/intern/settings" : "/instructor/settings";

  return (
    <div className="ml-auto flex items-center justify-end gap-3 text-right text-sm text-slate-600">
      <Link
        aria-label={`Open ${role.toLowerCase()} account settings${name ? ` for ${name}` : ""}`}
        className="flex items-center gap-3 rounded-lg px-2 py-1 hover:bg-slate-50"
        href={settingsHref}
      >
        {profileImageId ? (
          <Image
            src={`/api/v1/files/${encodeURIComponent(profileImageId)}/download?inline=1`}
            alt=""
            width={40}
            height={40}
            unoptimized
            className="size-10 rounded-full border border-slate-200 object-cover"
          />
        ) : (
          <Image
            src="/no_profile/no_profile_icon.avif"
            alt=""
            width={40}
            height={40}
            unoptimized
            className="size-10 rounded-full border border-slate-200 object-cover"
          />
        )}
        <span className="min-w-0">
          <span className="block truncate font-semibold text-slate-950">{name || "Account settings"}</span>
          {role === "Intern" && internCode && (
            <span className="block text-xs text-slate-600">Intern ID: {internCode}</span>
          )}
          {role === "Instructor" && (
            <span className="block text-xs text-slate-600">Instructor</span>
          )}
        </span>
      </Link>
      {failed && <span role="alert" className="text-red-800">Account identity could not be loaded.</span>}
    </div>
  );
}
