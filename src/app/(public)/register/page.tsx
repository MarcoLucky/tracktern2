import type { Metadata } from "next";
import { Card } from "@/components/shared/controls";
import { RegistrationForm } from "@/components/auth/RegistrationForm";

export const metadata: Metadata = {
  title: "Register | TernSkool",
  description: "Create an Intern or Instructor account.",
};

export default function RegisterPage() {
  return (
    <div className="mx-auto flex w-full max-w-7xl justify-center py-4 sm:py-6">
      <section aria-labelledby="registration-title" className="w-full max-w-2xl min-w-0">
        <Card>
          <h1 id="registration-title" className="ui-heading-2 text-center text-slate-950">
            Create your account
          </h1>
          <p className="ui-description mt-1 text-slate-600">
            Enter your details to get started with TernSkool.
          </p>
          <RegistrationForm />
        </Card>
      </section>
    </div>
  );
}
