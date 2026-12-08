import { Badge } from "./Badge";
import { LandingIcon, type LandingIconName } from "./Icon";

const features: { title: string; description: string; icon: LandingIconName }[] = [
  { title: "Smart Attendance", description: "Record daily time-in and time-out with location verification.", icon: "clock" },
  { title: "Progress Tracking", description: "Monitor your rendered and remaining internship hours.", icon: "chart" },
  { title: "Practicum Tasks", description: "View assigned tasks and submit requirements.", icon: "check" },
  { title: "Digital Reports", description: "Submit and manage your accomplishment reports.", icon: "file" },
  { title: "Classroom Management", description: "Connect interns and instructors within your classroom.", icon: "classroom" },
  { title: "Approval Workflow", description: "Allow instructors to review and approve your submissions.", icon: "shieldCheck" },
];

export function Features() {
  return (
    <section aria-labelledby="features-title" className="landing-features" id="features">
      <div className="landing-container features-layout">
        <div className="features-list">
          <Badge>Platform features</Badge>
          <h2 className="section-heading" id="features-title">
            Everything you need for <em>practicum success.</em>
          </h2>
          <p className="section-intro">One connected platform for your entire internship journey.</p>
          <ul className="feature-rows">
            {features.map(({ title, description, icon }, index) => (
              <li className="feature-row" key={title}>
                <span aria-hidden="true" className="feature-row-icon"><LandingIcon name={icon} /></span>
                <span className="feature-row-copy"><strong>{title}</strong><small>{description}</small></span>
                <span aria-hidden="true" className="feature-row-index">{String(index + 1).padStart(2, "0")}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
