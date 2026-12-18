import { AccountSettings } from "@/components/shared/AccountSettings";
import { InternDriveStorage } from "@/components/intern/InternDriveStorage";

export default function InternSettingsPage() {
  return <div className="space-y-6"><AccountSettings role="INTERN" /><InternDriveStorage /></div>;
}
