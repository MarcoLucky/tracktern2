"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useGSAP } from "@gsap/react";
import { BrandLogo } from "@/components/shared/BrandLogo";
import { LandingIcon } from "@/components/landing/Icon";
import { animateNav } from "@/components/landing/animations/nav";

type PublicLink = {
  label: string;
  href: string;
};

export function PublicNavigationClient({ dashboardHref }: { dashboardHref: string | null }) {
  const navWrap = useRef<HTMLElement>(null);
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const links: PublicLink[] = [
    { label: "Home", href: "/" },
    { label: dashboardHref ? "Dashboard" : "Login", href: dashboardHref ?? "/login" },
    { label: "Register", href: "/register" },
  ];

  useEffect(() => {
    if (!mobileMenuOpen) return;

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setMobileMenuOpen(false);
    }

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [mobileMenuOpen]);

  useGSAP(() => {
    if (navWrap.current) return animateNav(navWrap.current);
  }, { scope: navWrap });

  function isActive(href: string) {
    return href === "/" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <header className="landing-nav-wrap" ref={navWrap}>
      <nav aria-label="Main navigation" className="landing-nav">
        <Link aria-label="TernSkool home" className="landing-brand" href="/">
          <BrandLogo className="h-10 w-36" priority />
        </Link>
        <div className="landing-nav-links">
          {links.slice(0, 2).map(({ label, href }) => (
            <Link
              aria-current={isActive(href) ? "page" : undefined}
              className="landing-nav-link"
              href={href}
              key={label}
            >
              {label}
              <span aria-hidden="true" className="landing-nav-underline" />
            </Link>
          ))}
        </div>
        <div className="landing-nav-actions">
          <Link className="landing-button landing-button--primary landing-nav-cta" href="/register">Register</Link>
          <button
            aria-controls="landing-mobile-menu"
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
            className="landing-menu-button"
            onClick={() => setMobileMenuOpen((open) => !open)}
            type="button"
          >
            <LandingIcon name={mobileMenuOpen ? "close" : "menu"} />
          </button>
        </div>
        <div className={`landing-mobile-menu${mobileMenuOpen ? " is-open" : ""}`} id="landing-mobile-menu">
          {links.map(({ label, href }) => (
            <Link
              aria-current={isActive(href) ? "page" : undefined}
              className="landing-mobile-link"
              href={href}
              key={label}
              onClick={() => setMobileMenuOpen(false)}
            >
              {label}
            </Link>
          ))}
        </div>
      </nav>
    </header>
  );
}
