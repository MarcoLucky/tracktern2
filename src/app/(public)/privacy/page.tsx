import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy | TernSkool",
  description: "How TernSkool handles account, practicum, and Google Drive data.",
};

export default function PrivacyPage() {
  return (
    <article className="mx-auto w-full max-w-3xl space-y-8 py-10 text-slate-700 sm:py-14">
      <header className="space-y-3 border-b border-slate-200 pb-6">
        
        <h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">Privacy Policy</h1>
        
        <p>
          TernSkool helps interns record attendance and practicum work, and helps instructors review that work.
          This policy explains what information the service uses and how it is handled.
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-slate-950">Information we handle</h2>
        <p>
          Account information includes your name, email address, role, password credential or Google account identity,
          and account settings. You may also provide a contact number, course, intern code, company details, and profile image.
        </p>
        <p>
          Practicum information includes classroom membership, attendance and time records, daily accomplishments,
          reports, requirements, submissions, instructor reviews, messages or announcements, and files you upload.
          Technical information includes session and security records needed to operate and protect the service.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-slate-950">How we use information</h2>
        <p>
          We use this information to create and secure accounts, verify email addresses, provide intern and instructor
          workspaces, record and review training activity, deliver requested emails, store files, and investigate service errors or abuse.
          Instructors and coordinators can access information needed to manage their assigned classrooms and review submissions.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-slate-950">Google sign-in and Google Drive</h2>
        <p>
          If you use Google sign-in, Google provides your account identifier, verified email address, and basic profile
          information so we can identify your TernSkool account. Google sign-in does not grant access to your Drive files.
        </p>
        <p>
          An intern can separately choose to connect Google Drive. TernSkool requests the <code>drive.file</code> permission
          to create and manage the practicum images it stores in that intern&apos;s Drive. The service stores the connected
          Google account identifier and email, file references, and an encrypted refresh credential so it can access those
          files when needed for reports, previews, and instructor review. It may check Drive storage availability.
          TernSkool does not request permission to read all files in your Drive.
        </p>
        <p>
          You can disconnect Drive in Intern Settings. Disconnecting revokes the stored connection credentials; it does
          not automatically remove files already created in your Drive or erase practicum records already submitted to
          TernSkool. Files in your Drive remain subject to your Google account settings.
        </p>
        <p>
          TernSkool&apos;s use of information received from Google APIs follows the{" "}
          <a className="text-blue-700 underline" href="https://developers.google.com/terms/api-services-user-data-policy">
            Google API Services User Data Policy
          </a>, including its Limited Use requirements. We use Google data to provide the features you choose,
          do not sell it, and do not use it for advertising.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-slate-950">Storage, service providers, and security</h2>
        <p>
          TernSkool uses Cloudflare Workers to run the service, Cloudflare D1 for application records, and Cloudflare R2
          for uploaded files and generated documents. Connected interns&apos; practicum images may be stored in their Google
          Drive instead. Resend processes email addresses and message contents to deliver verification and account emails.
          These providers may process data in locations outside your country.
        </p>
        <p>
          The application limits access by account role and classroom assignment, hashes email/password credentials,
          uses secure HTTP-only session cookies on the deployed site, and encrypts stored Google Drive refresh credentials.
          No online service can guarantee absolute security. Please report suspected unauthorized access promptly.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-slate-950">Retention and your choices</h2>
        <p>
          We keep account and practicum records while needed to provide the service, maintain training records, resolve
          disputes, and meet applicable obligations. Session and verification records have shorter operational lifetimes.
          A Drive disconnection removes usable stored Drive credentials, but existing classroom records, submitted reports,
          and files may remain until separately removed under the applicable retention requirements.
        </p>
        <p>
          You can update available profile fields in account settings and disconnect Drive in Intern Settings. To request
          access to, correction of, or deletion of other personal information, contact the TernSkool operator through your
          instructor or coordinator. Some records may need to be retained for training administration or legal reasons.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold text-slate-950">Changes and contact</h2>
        <p>
          We may update this policy as the service changes. The effective date above identifies this version. For privacy
          questions or requests, contact the TernSkool operator through your instructor or coordinator.
        </p>
        <p>Read our <Link className="text-blue-700 underline" href="/terms">Terms of Service</Link>.</p>
      </section>
    </article>
  );
}
