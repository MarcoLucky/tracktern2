import { gsap, SplitText } from "@/lib/gsap";

export function animateHero(section: HTMLElement) {
  const media = gsap.matchMedia(section);
  media.add("(prefers-reduced-motion: no-preference)", () => {
    const headline = section.querySelector<HTMLElement>("[data-hero-headline]");
    const lines = headline ? SplitText.create(headline, { type: "lines", mask: "lines" }) : null;
    const image = section.querySelector<HTMLElement>("[data-hero-image]");
    const counterElements = section.querySelectorAll<HTMLElement>("[data-count]");
    const timeline = gsap.timeline({ defaults: { ease: "power3.out" } });

    if (lines) timeline.fromTo(lines.lines, { yPercent: 100 }, { yPercent: 0, stagger: 0.08, duration: 0.8 });
    if (image) timeline.fromTo(image, { scale: 0.96, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.75 }, 0.2);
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
