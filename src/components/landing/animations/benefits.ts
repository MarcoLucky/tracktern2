import { gsap } from "@/lib/gsap";

export function animateBenefits(section: HTMLElement) {
  const media = gsap.matchMedia(section);
  media.add("(prefers-reduced-motion: no-preference)", () => {
    gsap.fromTo(section.querySelectorAll("[data-benefit]"), { y: 24, opacity: 0 }, {
      y: 0,
      opacity: 1,
      duration: 0.65,
      stagger: 0.08,
      ease: "power3.out",
      scrollTrigger: { trigger: section, start: "top 85%", once: true },
    });
  });
  return () => media.revert();
}
