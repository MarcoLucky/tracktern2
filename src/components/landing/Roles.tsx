"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import { useGSAP } from "@gsap/react";
import { Flip } from "@/lib/gsap";
import { LandingIcon } from "./Icon";
import { flipRoleCard } from "./animations/roles";

const roleContent = {
  Interns: [
    "Record daily attendance",
    "Monitor internship progress",
    "Submit accomplishment reports",
    "Manage assigned tasks",
  ],
  Instructors: [
    "Manage classrooms",
    "Monitor intern attendance",
    "Approve or reject submissions",
    "Review internship progress",
  ],
};

const roleDescriptions: Record<RoleName, string> = {
  Interns: "Keep your practicum journey organized, from attendance to final reports.",
  Instructors: "Manage your classrooms and guide interns through every submission.",
};

type RoleName = keyof typeof roleContent;

export function Roles() {
  const section = useRef<HTMLElement>(null);
  const previousState = useRef<ReturnType<typeof Flip.getState> | null>(null);
  const [activeRole, setActiveRole] = useState<RoleName>("Interns");
  const [motionState, setMotionState] = useState(0);

  const changeRole = useCallback((role: RoleName) => {
    if (role === activeRole) return;
    const card = section.current?.querySelector<HTMLElement>("[data-role-card]");
    if (card) previousState.current = Flip.getState(card);
    setActiveRole(role);
    setMotionState((value) => value + 1);
  }, [activeRole]);

  useGSAP(() => {
    if (section.current && previousState.current) {
      const state = previousState.current;
      previousState.current = null;
      return flipRoleCard(section.current, state);
    }
  }, { scope: section, dependencies: [motionState], revertOnUpdate: true });

  function onTabKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const nextRole = activeRole === "Interns" ? "Instructors" : "Interns";
    changeRole(nextRole);
    section.current?.querySelector<HTMLButtonElement>(`[data-role-tab="${nextRole}"]`)?.focus();
  }

  return (
    <section aria-labelledby="roles-title" className="landing-roles" id="roles" ref={section}>
      <div className="landing-container">
        <div className="roles-header">
          <div>
            <h2 className="section-heading ui-heading-2" id="roles-title">Built for <em>interns and educators.</em></h2>
          </div>
          <div aria-label="Choose a role" className="role-tabs" onKeyDown={onTabKeyDown} role="tablist">
            {(["Interns", "Instructors"] as const).map((role) => (
              <button
                aria-controls="role-content"
                aria-selected={activeRole === role}
                className={`role-tab${activeRole === role ? " is-active" : ""}`}
                data-role-tab={role}
                id={`role-tab-${role.toLowerCase()}`}
                key={role}
                onClick={() => changeRole(role)}
                role="tab"
                type="button"
              >
                For {role}
              </button>
            ))}
          </div>
        </div>
        <article aria-labelledby={`role-tab-${activeRole.toLowerCase()}`} className="role-card" data-role-card id="role-content" role="tabpanel">
          <div className="role-art">
            <Image
              alt={activeRole === "Interns" ? "A student working on an internship" : "An instructor supporting an intern"}
              height={382}
              src={activeRole === "Interns" ? "/images/student.jpg" : "/images/instructor.jpg"}
              width={512}
            />
          </div>
          <div className="role-details">
            <h3>For {activeRole}</h3>
            <p>{roleDescriptions[activeRole]}</p>
            <ul>
              {roleContent[activeRole].map((item) => (
                <li key={item}><span aria-hidden="true"><LandingIcon name="check" /></span>{item}</li>
              ))}
            </ul>
            <Link
              aria-label={activeRole === "Interns" ? "Get started as an intern" : "Sign in as an instructor"}
              className="landing-button landing-button--primary role-next-link"
              href={activeRole === "Interns" ? "/register" : "/login"}
            >
              {activeRole === "Interns" ? "Get Started as an Intern" : "Sign In as an Instructor"}
              <LandingIcon name="arrowRight" />
            </Link>
          </div>
        </article>
      </div>
    </section>
  );
}
