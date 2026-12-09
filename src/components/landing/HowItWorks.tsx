"use client";

import { useRef } from "react";
import { useGSAP } from "@gsap/react";
import { Badge } from "./Badge";
import { LandingIcon, type LandingIconName } from "./Icon";
import { animateWorkflow } from "./animations/how-it-works";

const steps: { title: string; description: string; icon: LandingIconName }[] = [
  { title: "Create an Account", description: "Register as an intern or instructor.", icon: "userPlus" },
  { title: "Join a Classroom", description: "Connect to your assigned classroom.", icon: "users" },
  { title: "Record & Submit", description: "Log attendance and complete requirements.", icon: "check" },
  { title: "Monitor Progress", description: "Track your hours, reports, and overall progress.", icon: "chart" },
];

export function HowItWorks() {
  const section = useRef<HTMLElement>(null);
  useGSAP(() => {
    if (section.current) return animateWorkflow(section.current);
  }, { scope: section });

  return (
    <section aria-labelledby="workflow-title" className="workflow-section" id="how-it-works" ref={section}>
      <div className="landing-container">
        <Badge>How it works</Badge>
        <h2 className="section-heading workflow-heading ui-heading-2" id="workflow-title">
          Get started in <em>4 simple steps.</em>
        </h2>
        <div className="workflow-track">
          <svg aria-hidden="true" className="workflow-line" preserveAspectRatio="none" viewBox="0 0 1200 170">
            <path d="M25 143 C210 143 245 115 400 115 S590 87 700 87 S920 56 1175 18" data-workflow-path fill="none" />
          </svg>
          <ol className="workflow-steps">
            {steps.map(({ title, description, icon }, index) => (
              <li className="workflow-step" data-workflow-node key={title}>
                <span aria-hidden="true" className="workflow-number">{String(index + 1).padStart(2, "0")}</span>
                <span aria-hidden="true" className="workflow-node"><LandingIcon name={icon} /></span>
                <h3>{title}</h3>
                <p>{description}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
