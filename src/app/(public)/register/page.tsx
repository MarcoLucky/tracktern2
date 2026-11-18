import type { Metadata } from "next";
import Image from "next/image";
import { Card } from "@/components/shared/controls";
import { RegistrationForm } from "@/components/auth/RegistrationForm";

export const metadata: Metadata = {
  title: "Register | TrackTern",
  description: "Create an Intern or Instructor account.",
};

export default function RegisterPage() {
  return (
    <div className="mx-auto grid max-w-6xl gap-5 py-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(24rem,.9fr)] lg:items-center">
      <Card className="overflow-hidden !p-0">
        <Image
          src="/images/registration.jpg"
          alt="An intern and instructor reviewing internship progress together."
          width={512}
          height={288}
          sizes="(min-width: 1024px) 55vw, 100vw"
          priority
          className="h-full w-full object-cover"
        />
      </Card>
      <Card className="p-5 sm:p-7">
        <h1 className="text-2xl font-bold tracking-tight text-slate-950">Create your account</h1>
        <RegistrationForm />
      </Card>
    </div>
  );
}
