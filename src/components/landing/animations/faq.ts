import { gsap } from "@/lib/gsap";

export function animateFaq(section: HTMLElement) {
  const media = gsap.matchMedia(section);
  media.add("(prefers-reduced-motion: no-preference)", () => {
    const panels = section.querySelectorAll<HTMLElement>("[data-faq-panel]");
    const listeners: Array<{ panel: HTMLElement; handler: () => void }> = [];
    panels.forEach((panel) => {
      const handler = () => {
        const details = panel.closest("details");
        const content = panel.querySelector<HTMLElement>("[data-faq-content]");
        const chevron = panel.querySelector<HTMLElement>(".faq-chevron");
        if (!details || !content) return;
        if (chevron) {
          gsap.fromTo(chevron, { rotation: details.open ? 0 : 180 }, {
            rotation: details.open ? 180 : 0,
            duration: 0.3,
            ease: "power2.out",
            overwrite: true,
          });
        }
        if (details.open) {
          gsap.fromTo(content, { height: 0, opacity: 0 }, {
            height: "auto",
            opacity: 1,
            duration: 0.35,
            ease: "power2.out",
            overwrite: true,
          });
        } else {
          gsap.to(content, { height: 0, opacity: 0, duration: 0.25, ease: "power2.in", overwrite: true });
        }
      };
      panel.addEventListener("toggle", handler);
      listeners.push({ panel, handler });
    });
    return () => listeners.forEach(({ panel, handler }) => panel.removeEventListener("toggle", handler));
  });
  return () => media.revert();
}
