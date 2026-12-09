"use client";

import { useRef } from "react";
import { useGSAP } from "@gsap/react";
import { Button } from "./Button";
import { LandingIcon } from "./Icon";
import { animateCta } from "./animations/cta";

export function Cta() {
  const section = useRef<HTMLElement>(null);
  useGSAP(() => {
    if (section.current) return animateCta(section.current);
  }, { scope: section });

  return (
    <section aria-labelledby="cta-title" className="landing-cta" ref={section}>
      <div className="cta-copy">
        <h2 className="ui-heading-2" id="cta-title">Start your internship <em>journey with TernSkool.</em></h2>
        <p>A simpler, smarter, and more organized way to manage your OJT.</p>
        <Button appearance="light" href="/register">Get Started <LandingIcon name="arrowRight" /></Button>
      </div>
      <div aria-hidden="true" className="cta-art">
        <span className="cta-orbit cta-orbit--one" />
        <span className="cta-orbit cta-orbit--two" />
        <span className="cta-ring"><svg viewBox="0 0 180 180"><circle cx="90" cy="90" data-cta-ring fill="none" r="82" /></svg></span>
        <span className="cta-cap" data-cap><LandingIcon name="graduationCap" /></span>
      </div>
    </section>
  );
}
