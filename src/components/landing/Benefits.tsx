"use client";

import { useRef } from "react";
import { useGSAP } from "@gsap/react";
import { LandingIcon, type LandingIconName } from "./Icon";
import { animateBenefits } from "./animations/benefits";

const benefits: { icon: LandingIconName; title: string; description: string }[] = [
  { icon: "chart", title: "Effortless Tracking", description: "Record attendance and requirements in just a few clicks." },
  { icon: "shieldCheck", title: "Secure Records", description: "Your internship data is protected and well-organized." },
  { icon: "users", title: "Stay Connected", description: "Collaborate with your instructors in one platform." },
];

export function Benefits() {
  const section = useRef<HTMLElement>(null);
  useGSAP(() => {
    if (section.current) return animateBenefits(section.current);
  }, { scope: section });

  return (
    <section aria-label="TernSkool benefits" className="benefits-band" ref={section}>
      <div className="landing-container benefits-grid">
        {benefits.map(({ icon, title, description }) => (
          <article className="benefit-item" data-benefit key={title}>
            <span aria-hidden="true" className="benefit-icon"><LandingIcon name={icon} /></span>
            <div><h2>{title}</h2><p>{description}</p></div>
          </article>
        ))}
      </div>
    </section>
  );
}
