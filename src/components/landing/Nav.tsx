"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useGSAP } from "@gsap/react";
import { LandingIcon } from "./Icon";
import { animateNav } from "./animations/nav";

const links = [
  { label: "Home", href: "#home" },
  { label: "Features", href: "#features" },
  { label: "How It Works", href: "#how-it-works" },
  { label: "FAQs", href: "#faqs" },
];

export function Nav() {
  const navWrap = useRef<HTMLElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuReady, setMenuReady] = useState(false);

  useEffect(() => setMenuReady(true), []);

  useEffect(() => {
    if (!menuOpen) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen]);

  useGSAP(() => {
    if (navWrap.current) return animateNav(navWrap.current);
  }, { scope: navWrap });

  return (
    <header className="landing-nav-wrap" ref={navWrap}>
      <nav aria-label="Main navigation" className="landing-nav">
        <Link aria-label="TernSkool home" className="landing-brand" href="#home">
          <Image alt="" height={32} src="/images/logo.svg" width={142} />
        </Link>
        <div className={`landing-nav-links${menuOpen ? " is-open" : menuReady ? " is-closed" : ""}`} id="landing-navigation-links">
          {links.map(({ label, href }) => (
            <a className="landing-nav-link" href={href} key={label} onClick={() => setMenuOpen(false)}>
              {label}
              <span aria-hidden="true" className="landing-nav-underline" />
            </a>
          ))}
        </div>
        <div className="landing-nav-actions">
          <Link className="landing-login-link" href="/login">Login</Link>
          <Link className="landing-button landing-button--primary landing-nav-cta" href="/register">Get Started</Link>
          {menuReady && <button
            aria-controls="landing-navigation-links"
            aria-expanded={menuOpen}
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            className="landing-menu-button"
            onClick={() => setMenuOpen((open) => !open)}
            type="button"
          >
            <LandingIcon name={menuOpen ? "close" : "menu"} />
          </button>}
        </div>
      </nav>
    </header>
  );
}
