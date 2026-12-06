import { gsap, SplitText } from "@/lib/gsap";

export function animateHero(section: HTMLElement) {
  const media = gsap.matchMedia(section);
  media.add("(prefers-reduced-motion: no-preference)", () => {
    const headline = section.querySelector<HTMLElement>("[data-hero-headline]");
    const lines = headline ? SplitText.create(headline, { type: "lines", mask: "lines" }) : null;
    const ring = section.querySelector<SVGCircleElement>("[data-progress-ring]");
    const knob = section.querySelector<HTMLElement>("[data-progress-knob]");
    const dashboard = section.querySelector<HTMLElement>("[data-dashboard]");
    const progress = section.querySelector<HTMLElement>("[data-ojt-bar]");
    const counterElements = section.querySelectorAll<HTMLElement>("[data-count]");
    const orbits = section.querySelectorAll<HTMLElement>("[data-orbit]");
    const timeline = gsap.timeline({ defaults: { ease: "power3.out" } });

    if (lines) timeline.fromTo(lines.lines, { yPercent: 100 }, { yPercent: 0, stagger: 0.08, duration: 0.8 });
    if (ring) {
      const length = ring.getTotalLength();
      gsap.set(ring, { strokeDasharray: length, strokeDashoffset: length });
      timeline.to(ring, { strokeDashoffset: length * 0.33, duration: 1.1 }, 0.1);
    }
    if (knob) timeline.fromTo(knob, { rotation: 0 }, { rotation: 241.2, duration: 1.1 }, 0.1);
    if (dashboard) timeline.fromTo(dashboard, { scale: 0.96, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.75 }, 0.2);
    if (progress) timeline.fromTo(progress, { scaleX: 0 }, { scaleX: 0.67, duration: 0.8 }, 0.4);
    orbits.forEach((orbit, index) => {
      const direction = index === 1 ? -1 : 1;
      const duration = [72, 96, 120][index] ?? 120;
      gsap.to(orbit, { rotation: direction * 360, duration, ease: "none", repeat: -1 });
    });
    counterElements.forEach((element) => {
      const target = Number(element.dataset.count);
      const value = { current: 0 };
      timeline.to(value, {
        current: target,
        duration: 1,
        snap: { current: 1 },
        onUpdate: () => { element.textContent = String(value.current); },
      }, 0.25);
    });

    return () => lines?.revert();
  });
  return () => media.revert();
}
