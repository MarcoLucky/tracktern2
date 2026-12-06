import { gsap } from "@/lib/gsap";

export function animateCta(section: HTMLElement) {
  const media = gsap.matchMedia(section);
  media.add("(prefers-reduced-motion: no-preference)", () => {
    const ring = section.querySelector<SVGCircleElement>("[data-cta-ring]");
    const cap = section.querySelector<HTMLElement>("[data-cap]");
    if (ring) {
      const length = ring.getTotalLength();
      gsap.set(ring, { strokeDasharray: length, strokeDashoffset: length });
      gsap.to(ring, {
        strokeDashoffset: 0,
        duration: 1.2,
        ease: "power2.out",
        scrollTrigger: { trigger: section, start: "top 80%", once: true },
      });
    }
    if (cap) {
      gsap.to(cap, {
        y: -6,
        duration: 1.5,
        ease: "sine.inOut",
        yoyo: true,
        repeat: -1,
        scrollTrigger: { trigger: section, start: "top bottom", end: "bottom top", toggleActions: "play pause play pause" },
      });
    }
  });
  return () => media.revert();
}
