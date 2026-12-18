"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Alert, Card, FileUpload, FormSummary, Input, PasswordInput, Select, StatusBadge } from "@/components/shared/controls";
import { Dialog } from "@/components/shared/dialog";
import { ApiError, apiRequest } from "@/shared/api-client";
import type { AccountProfileDto, FieldErrors } from "@/shared/api";
import type { FileMetadataDto } from "@/shared/files";
import { COURSE_OPTIONS } from "@/shared/courses";
import { useAutoDismissMessage } from "@/shared/use-auto-dismiss-message";
import { useMapAddresses } from "@/shared/map-address";
import { Button } from "./button";

type AccountRole = "INTERN" | "INSTRUCTOR";
type Values = {
  firstName: string;
  lastName: string;
  contactNumber: string;
  companyName: string;
  companyLocation: string;
  course: string;
};
type FormProblem = {
  message: string;
  requestId: string | null;
  fields: FieldErrors;
  code: string;
};

const emptyValues: Values = {
  firstName: "",
  lastName: "",
  contactNumber: "",
  companyName: "",
  companyLocation: "",
  course: "",
};

function profileValues(profile: AccountProfileDto): Values {
  return {
    firstName: profile.firstName,
    lastName: profile.lastName,
    contactNumber: profile.contactNumber ?? "",
    companyName: profile.role === "INTERN" ? profile.companyName ?? "" : "",
    companyLocation: profile.role === "INTERN" ? profile.companyLocation ?? "" : "",
    course: profile.role === "INTERN" ? profile.course ?? "" : "",
  };
}

function problemFrom(error: unknown): FormProblem {
  if (error instanceof ApiError) {
    const message = error.code === "PASSWORD_NOT_SET"
      ? "This account has no password set. Use the verified-email password recovery flow to set one."
      : error.message;
    return { message, requestId: error.requestId, fields: error.fields, code: error.code };
  }
  return {
    message: "Something went wrong. Please try again.",
    requestId: null,
    fields: {},
    code: "REQUEST_FAILED",
  };
}

export function AccountSettings({ role }: { role: AccountRole }) {
  const [profile, setProfile] = useState<AccountProfileDto | null>(null);
  const [values, setValues] = useState<Values>(emptyValues);
  const [profileFiles, setProfileFiles] = useState<FileMetadataDto[]>([]);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [profileProblem, setProfileProblem] = useState<FormProblem | null>(null);
  const [emailProblem, setEmailProblem] = useState<FormProblem | null>(null);
  const [passwordProblem, setPasswordProblem] = useState<FormProblem | null>(null);
  const [notice, setNotice] = useAutoDismissMessage();
  const [noticeError, setNoticeError] = useState("");
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [emailBusy, setEmailBusy] = useState(false);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [courseLockOpen, setCourseLockOpen] = useState(false);
  const savedLocations = profile?.role === "INTERN" ? profile.savedLocations : [];
  const resolvedAddresses = useMapAddresses(savedLocations);

  useEffect(() => {
    let active = true;
    apiRequest<AccountProfileDto>("/api/v1/auth/me")
      .then(({ data }) => {
        if (!active) return;
        if (data.role !== role) {
          setProfileProblem({
            message: "This account does not match the current portal.",
            requestId: null,
            fields: {},
            code: "FORBIDDEN",
          });
          return;
        }
        setProfile(data);
        setValues(profileValues(data));
        setProfileFiles(data.profileImage ? [data.profileImage] : []);
      })
      .catch((error: unknown) => {
        if (active) setProfileProblem(problemFrom(error));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [role]);

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setProfileProblem(null);
    setNotice("");
    setNoticeError("");
    const oldImageId = profile?.profileImage?.id;
    const common = {
      firstName: values.firstName,
      lastName: values.lastName,
      contactNumber: values.contactNumber.trim() || null,
      profileFileId: profileFiles[0]?.id ?? null,
    };
    const preserveLegacyCourse = profile?.role === "INTERN"
      && values.course === profile.course
      && Boolean(values.course)
      && !COURSE_OPTIONS.some((course) => course === values.course);
    const body = role === "INTERN"
      ? {
          ...common,
          companyName: values.companyName.trim() || null,
          companyLocation: values.companyLocation.trim() || null,
          ...(preserveLegacyCourse ? {} : { course: values.course.trim() || null }),
        }
      : common;
    try {
      const { data } = await apiRequest<AccountProfileDto>("/api/v1/auth/me", {
        method: "PATCH",
        body,
      });
      if (data.role !== role) throw new Error("The server returned a profile for a different portal.");
      setProfile(data);
      setValues(profileValues(data));
      setProfileFiles(data.profileImage ? [data.profileImage] : []);
      window.dispatchEvent(new CustomEvent("tracktern:profile-updated", { detail: data }));
      setNotice("Your profile changes have been saved.");
      if (oldImageId && oldImageId !== data.profileImage?.id) {
        try {
          await apiRequest(`/api/v1/files/${encodeURIComponent(oldImageId)}`, { method: "DELETE" });
        } catch {
          setNotice("");
          setNoticeError("Your profile was saved, but the old photo could not be queued for removal.");
        }
      }
    } catch (error) {
      setProfileProblem(problemFrom(error));
      if (error instanceof ApiError && error.code === "COURSE_LOCKED_ACTIVE_CLASSROOM") setCourseLockOpen(true);
    } finally {
      setSaving(false);
    }
  }

  async function requestEmailChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEmailBusy(true);
    setEmailProblem(null);
    setNotice("");
    setNoticeError("");
    try {
      const { data } = await apiRequest<{ requested: true; pendingEmail: string }>("/api/v1/auth/email-change/request", {
        method: "POST",
        body: { newEmail },
      });
      if (profile) {
        setProfile({ ...profile, pendingEmail: data.pendingEmail });
      }
      setNotice("A verification code has been queued for the new address. Your current login email remains unchanged until confirmation.");
      setEmailCode("");
    } catch (error) {
      setEmailProblem(problemFrom(error));
    } finally {
      setEmailBusy(false);
    }
  }

  async function confirmEmailChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEmailBusy(true);
    setEmailProblem(null);
    try {
      await apiRequest("/api/v1/auth/email-change/confirm", {
        method: "POST",
        body: { code: emailCode },
      });
      window.location.assign("/login?notice=email-changed");
    } catch (error) {
      setEmailProblem(problemFrom(error));
      setEmailBusy(false);
    }
  }

  async function submitPasswordChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPasswordBusy(true);
    setPasswordProblem(null);
    try {
      await apiRequest<{ changed: true; signInRequired: false }>("/api/v1/auth/password/change", {
        method: "POST",
        body: { currentPassword, newPassword, confirmPassword },
      });
      setPasswordDialogOpen(false);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setNotice("Password changed successfully. Other active sessions have been signed out.");
      setNoticeError("");
    } catch (error) {
      setPasswordProblem(problemFrom(error));
    } finally {
      setPasswordBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="ui-heading-1 text-slate-950">Account settings</h1>
        <p className="ui-description text-slate-600">Manage your profile and account security.</p>
      </header>

      {notice && <Alert>{notice}</Alert>}
      {noticeError && <Alert error>{noticeError}</Alert>}
      {profileProblem && <FormSummary message={profileProblem.message} requestId={profileProblem.requestId} />}
      {loading ? (
        <p role="status" className="text-sm text-slate-600">Loading your profile…</p>
      ) : profile ? (
        <>
          <form className="space-y-6" onSubmit={(event) => void saveProfile(event)}>
            <Card className="space-y-5">
              <h2 className="ui-heading-2 text-slate-950">Profile</h2>
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                <div className="grid size-28 shrink-0 place-items-center overflow-hidden rounded-full border border-slate-200 bg-slate-100">
                  {profileFiles[0] ? (
                    <Image
                      src={`/api/v1/files/${encodeURIComponent(profileFiles[0].id)}/download?inline=1`}
                      alt="Your profile photo"
                      width={112}
                      height={112}
                      unoptimized
                      className="size-28 rounded-full object-cover"
                    />
                  ) : (
                    <Image
                      src="/no_profile/no_profile_icon.avif"
                      alt="Default profile icon"
                      width={112}
                      height={112}
                      unoptimized
                      className="size-28 rounded-full object-cover"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <FileUpload
                    purpose="PROFILE_IMAGE"
                    value={profileFiles}
                    onChange={setProfileFiles}
                    showFileName={false}
                    showUploadedFiles={false}
                    replaceExisting
                    onBusyChange={setUploadBusy}
                  />
                  {profileProblem?.fields.profileFileId && (
                    <p role="alert" className="mt-2 text-sm text-red-800">{profileProblem.fields.profileFileId}</p>
                  )}
                </div>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="First name"
                  required
                  maxLength={100}
                  value={values.firstName}
                  error={profileProblem?.fields.firstName}
                  onChange={(event) => setValues((current) => ({ ...current, firstName: event.target.value }))}
                />
                <Input
                  label="Last name"
                  required
                  maxLength={100}
                  value={values.lastName}
                  error={profileProblem?.fields.lastName}
                  onChange={(event) => setValues((current) => ({ ...current, lastName: event.target.value }))}
                />
                <Input
                  label="Contact number"
                  type="tel"
                  maxLength={40}
                  placeholder="Add a contact number"
                  value={values.contactNumber}
                  error={profileProblem?.fields.contactNumber}
                  onChange={(event) => setValues((current) => ({ ...current, contactNumber: event.target.value }))}
                />
              </div>

              {role === "INTERN" && profile.role === "INTERN" && (
                <>
                  <Input label="Intern ID" value={profile.internCode} readOnly />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Input
                      label="Company name"
                      maxLength={120}
                      placeholder="Add your company name"
                      value={values.companyName}
                      error={profileProblem?.fields.companyName}
                      onChange={(event) => setValues((current) => ({ ...current, companyName: event.target.value }))}
                    />
                    <Select
                      label="Company location"
                      value={values.companyLocation}
                      error={profileProblem?.fields.companyLocation}
                      onChange={(event) => setValues((current) => ({ ...current, companyLocation: event.target.value }))}
                    >
                      <option value="">Select a saved map location</option>
                      {values.companyLocation && !savedLocations.some((pin) => (pin.mapAddress || resolvedAddresses[pin.id]) === values.companyLocation) && <option value={values.companyLocation}>{values.companyLocation}</option>}
                      {savedLocations.map((pin) => {
                        const address = pin.mapAddress || resolvedAddresses[pin.id];
                        return address ? <option key={pin.id} value={address}>{pin.companyName} · {address}</option> : null;
                      })}
                    </Select>
                    {profile.courseLocked ? <div>
                      <span className="mb-1.5 block text-sm font-medium text-slate-900">Course</span>
                      <button type="button" className="w-full rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-left text-sm text-slate-700" onClick={() => setCourseLockOpen(true)}>{values.course || "No course selected"}</button>
                      <p className="mt-1 text-xs text-slate-600">Your course is locked while you are in an active classroom.</p>
                    </div> : <Select
                      label="Course"
                      value={values.course}
                      error={profileProblem?.fields.course}
                      hint="Choose your course to join a classroom."
                      onChange={(event) => setValues((current) => ({ ...current, course: event.target.value }))}
                    >
                      <option value="">Select a course</option>
                      {values.course && !COURSE_OPTIONS.some((course) => course === values.course) && (
                        <option value={values.course}>{values.course}</option>
                      )}
                      {COURSE_OPTIONS.map((course) => <option key={course} value={course}>{course}</option>)}
                    </Select>}
                  </div>
                </>
              )}

              <div className="space-y-2">
                <Input label="Login email" type="email" value={profile.email} readOnly />
                <div className="flex flex-wrap items-center gap-3">
                  <StatusBadge variant={profile.emailVerifiedAt ? "success" : "warning"}>
                    {profile.emailVerifiedAt ? "Email verified" : "Email not verified"}
                  </StatusBadge>
                  <Button type="button" variant="secondary" onClick={() => {
                    setEmailProblem(null);
                    setEmailDialogOpen(true);
                  }}>
                    Change email
                  </Button>
                </div>
                {profile.pendingEmail && (
                  <Alert>
                    <p>
                      Email change pending for <strong>{profile.pendingEmail}</strong>. Your current login email remains{" "}
                      <strong>{profile.email}</strong> until you verify the new address.
                    </p>
                  </Alert>
                )}
              </div>

              {profileProblem && <p role="alert" className="text-sm text-red-800">{profileProblem.message}</p>}
              <Button type="submit" loading={saving} disabled={uploadBusy}>Save profile</Button>
            </Card>
          </form>

          <Card className="space-y-4">
            <h2 className="ui-heading-2 text-slate-950">Password</h2>
            <p className="ui-description text-slate-600">Changing your password signs out other active sessions, but keeps this session signed in.</p>
            <Button type="button" variant="secondary" onClick={() => {
              setPasswordProblem(null);
              setPasswordDialogOpen(true);
            }}>
              Change password
            </Button>
          </Card>
        </>
      ) : !profileProblem ? (
        <Alert error>Your profile could not be loaded. Reload the page and try again.</Alert>
      ) : null}

      <Dialog
        open={courseLockOpen}
        title="Course cannot be changed"
        description="Your course is locked while you are in an active classroom. Leave the classroom or contact your Instructor before changing it."
        onClose={() => setCourseLockOpen(false)}
      >
        <Card className="mt-4 p-4 text-sm text-slate-700">Your current course remains {values.course || "unset"} while your classroom membership is active.</Card>
        <Button className="mt-4" type="button" onClick={() => setCourseLockOpen(false)}>Got it</Button>
      </Dialog>

      <Dialog
        open={emailDialogOpen}
        title="Change login email"
        description="A code will be sent to the new address. Your existing login email stays active until the code is confirmed."
        onClose={() => setEmailDialogOpen(false)}
      >
        {emailProblem && <FormSummary message={emailProblem.message} requestId={emailProblem.requestId} />}
        <form className="mt-4 space-y-4" onSubmit={(event) => void requestEmailChange(event)}>
          <Input
            label="New email address"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            value={newEmail}
            error={emailProblem?.fields.newEmail}
            onChange={(event) => setNewEmail(event.target.value)}
          />
          <Button type="submit" loading={emailBusy}>Send verification code</Button>
        </form>
        {profile?.pendingEmail && (
          <form className="mt-5 space-y-4 border-t border-slate-200 pt-4" onSubmit={(event) => void confirmEmailChange(event)}>
            <p className="text-sm text-slate-700">
              Enter the 8-digit code sent to <strong>{profile.pendingEmail}</strong>.
            </p>
            <Input
              label="Verification code"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              minLength={8}
              maxLength={8}
              value={emailCode}
              error={emailProblem?.fields.code}
              onChange={(event) => setEmailCode(event.target.value)}
            />
            <Button type="submit" loading={emailBusy}>Confirm new email</Button>
          </form>
        )}
      </Dialog>

      <Dialog
        open={passwordDialogOpen}
        title="Change password"
        description="Use a strong password that you do not use for another account. Other active sessions will be signed out, but this session will stay active."
        onClose={() => setPasswordDialogOpen(false)}
      >
        {passwordProblem && <FormSummary message={passwordProblem.message} requestId={passwordProblem.requestId} />}
        {passwordProblem?.code === "PASSWORD_NOT_SET" && (
          <p className="mt-3 text-sm text-slate-700">
            <Link className="font-semibold text-blue-800 underline" href="/forgot-password">
              Set a password with email recovery
            </Link>
          </p>
        )}
        <form className="mt-4 space-y-4" onSubmit={(event) => void submitPasswordChange(event)}>
          <PasswordInput
            label="Current password"
            autoComplete="current-password"
            required
            value={currentPassword}
            error={passwordProblem?.fields.currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
          />
          <PasswordInput
            label="New password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={128}
            hint="Use at least 12 characters. Common or easily guessed passwords are rejected."
            value={newPassword}
            error={passwordProblem?.fields.newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
          />
          <PasswordInput
            label="Confirm new password"
            autoComplete="new-password"
            required
            value={confirmPassword}
            error={passwordProblem?.fields.confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
          />
          <Button type="submit" loading={passwordBusy}>Change password</Button>
        </form>
      </Dialog>
    </div>
  );
}
