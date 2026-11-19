"use client";

import type { AccountRole } from "@/shared/api";

export function AccountTypeSelector({
  role,
  onChange,
  compact = false,
}: {
  role: AccountRole | null;
  onChange: (role: AccountRole) => void;
  compact?: boolean;
}) {
  return (
    <fieldset className={compact ? "" : "space-y-2"}>
      <legend className={compact ? "sr-only" : "text-sm font-medium text-slate-900"}>Account Type</legend>
      <div className={`grid grid-cols-2 overflow-hidden border border-slate-300 ${compact ? "rounded-sm" : "rounded-lg"}`}>
        {([
          ["INTERN", "Intern", "Intern / Student Trainee"],
          ["INSTRUCTOR", "Instructor", "Instructor / Coordinator"],
        ] as const).map(([value, label, compactLabel]) => (
          <label key={value} className="cursor-pointer">
            <input
              aria-label={label}
              checked={role === value}
              className="peer sr-only"
              name="accountType"
              onChange={() => onChange(value)}
              type="radio"
              value={value}
            />
            <span className={`flex items-center justify-center gap-1.5 text-center font-semibold text-slate-700 transition-colors peer-checked:bg-blue-600 peer-checked:text-white peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-blue-600 ${compact ? "min-h-9 px-1.5 text-xs" : "min-h-11 px-3 text-sm"}`}>
              {compact ? compactLabel : label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
