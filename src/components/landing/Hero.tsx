"use client";

import { useRef } from "react";
import { useGSAP } from "@gsap/react";
import { Badge } from "./Badge";
import { Button } from "./Button";
import { LandingIcon, type LandingIconName } from "./Icon";
import { animateHero } from "./animations/hero";

const dashboardRows: { name: string; icon: LandingIconName }[] = [
  { name: "Dashboard", icon: "grid" },
  { name: "Attendance", icon: "clock" },
  { name: "Tasks", icon: "check" },
  { name: "Reports", icon: "file" },
  { name: "Progress", icon: "chart" },
  { name: "Classroom", icon: "classroom" },
  { name: "Settings", icon: "settings" },
];

const statCards: { number: number; suffix: string; label: string; icon: LandingIconName }[] = [
  { number: 324, suffix: "h", label: "Rendered Hours", icon: "clock" },
  { number: 162, suffix: "h", label: "Remaining Hours", icon: "hourglass" },
  { number: 42, suffix: "", label: "Attendance Days", icon: "calendar" },
  { number: 12, suffix: "", label: "Approved Reports", icon: "file" },
];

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
          <h1 className="hero-heading" data-hero-headline id="hero-title">
            <span>Streamline Your University</span>
            <em>Internship &amp; OJT Compliance.</em>
          </h1>
          <p className="hero-description">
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

        <div aria-label="TernSkool practicum dashboard preview" className="hero-visual" role="img">
          <div aria-hidden="true" className="hero-orbits">
            <span data-orbit />
            <span data-orbit />
            <span data-orbit />
          </div>
          <svg aria-hidden="true" className="hero-progress-ring" viewBox="0 0 400 400">
            <circle className="hero-ring-track" cx="200" cy="200" r="176" />
            <circle data-progress-ring className="hero-ring-progress" cx="200" cy="200" r="176" />
          </svg>
          <span aria-hidden="true" className="hero-ring-knob" data-progress-knob><i /></span>
          <div className="hero-dashboard" data-dashboard>
            <aside className="dashboard-sidebar">
              <div className="dashboard-brand"><span>T</span> TernSkool</div>
              {dashboardRows.map(({ name, icon }, index) => (
                <div className={index === 0 ? "dashboard-side-item is-active" : "dashboard-side-item"} key={name}>
                  <LandingIcon className="dashboard-nav-icon" name={icon} />{name}
                </div>
              ))}
            </aside>
            <div className="dashboard-main">
              <div className="dashboard-heading">
                <div><strong>Dashboard</strong><small>Welcome to your internship progress.</small></div>
                <span aria-hidden="true" className="dashboard-avatar">A</span>
              </div>
              <div className="dashboard-stats">
                {statCards.map(({ number, suffix, label, icon }) => (
                  <div className="dashboard-stat" key={label}>
                    <LandingIcon className="dashboard-stat-icon" name={icon} />
                    <strong><span data-count={number}>{number}</span> {suffix}</strong>
                    <small>{label}</small>
                  </div>
                ))}
              </div>
              <div className="dashboard-progress">
                <div><strong>OJT Progress</strong><b>67%</b></div>
                <span className="dashboard-progress-track"><i data-ojt-bar /></span>
                <small>324 of 486 required hours</small>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
