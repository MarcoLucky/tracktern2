"use client";

import Image from "next/image";
import { useRef } from "react";
import { useGSAP } from "@gsap/react";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { LandingIcon } from "./Icon";
import { animateHero } from "./animations/hero";

export function Hero() {
  const section = useRef<HTMLElement>(null);

  useGSAP(() => {
    if (section.current) return animateHero(section.current);
  }, { scope: section });

  return (
    <section aria-labelledby="hero-title" className="landing-hero" id="home" ref={section}>
      <div className="landing-container hero-layout">
        <div className="hero-copy">
          <Badge>Built for interns and educators</Badge>
          <h1 className="hero-heading ui-heading-1" data-hero-headline id="hero-title">
            <span>Streamline Your University</span>
            <em>Internship &amp; OJT Compliance.</em>
          </h1>
          <p className="hero-description ui-description">
            Track daily attendance, record accomplishment reports, submit practicum tasks, and follow progress
            with your instructor in one connected platform.
          </p>
          <div className="hero-actions">
            <Button href="/register">Get Started as Intern <LandingIcon name="arrowRight" /></Button>
            <Button appearance="outline" href="/login">Sign In to Portal</Button>
          </div>
          <dl className="hero-stats">
            <div>
              <dt>Standard requirement</dt>
              <dd><span data-count="486">486</span> Hrs</dd>
              <p>Hours tracking</p>
            </div>
            <div>
              <dt>Digital records</dt>
              <dd>Paperless</dd>
              <p>Reports &amp; journals</p>
            </div>
            <div>
              <dt>Progress view</dt>
              <dd>Connected</dd>
              <p>Intern + instructor</p>
            </div>
          </dl>
        </div>

        <div className="hero-visual">
          <Image
            alt="An instructor and intern shaking hands."
            className="hero-illustration"
            data-hero-image="true"
            height={768}
            priority
            sizes="(max-width: 767px) calc(100vw - 24px), (max-width: 1023px) 48vw, 600px"
            src="/images/hero-section.webp"
            width={1152}
          />
        </div>
      </div>
    </section>
  );
}
