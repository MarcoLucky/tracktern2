import { PageState } from "@/components/shared/page-state";
import { InstructorClassroomDashboard } from "@/components/instructor/InstructorClassrooms";

export default function InstructorHome() {
  return <>
    <PageState kind="success" title="You're logged in as an Instructor" message="Your Instructor account is signed in." />
    <InstructorClassroomDashboard />
  </>;
}
