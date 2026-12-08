import { gsap, ScrollTrigger } from "@/lib/gsap";

export function animateNav(navWrap: HTMLElement) {
  const media = gsap.matchMedia(navWrap);
  void document.fonts.ready.then(() => ScrollTrigger.refresh());
  media.add("(prefers-reduced-motion: no-preference)", () => {
    const hoverHandlers: Array<{ link: HTMLElement; enter: () => void; leave: () => void }> = [];
    navWrap.querySelectorAll<HTMLElement>(".landing-nav-link").forEach((link) => {
      const underline = link.querySelector<HTMLElement>(".landing-nav-underline");
      if (!underline) return;
      const enter = () => gsap.to(underline, { scaleX: 1, duration: 0.25, ease: "power2.out" });
      const leave = () => gsap.to(underline, { scaleX: 0, duration: 0.25, ease: "power2.out" });
      link.addEventListener("mouseenter", enter);
      link.addEventListener("mouseleave", leave);
      hoverHandlers.push({ link, enter, leave });
    });
    ScrollTrigger.create({
      start: "top -40px",
      end: 99999,
      toggleClass: { targets: navWrap, className: "is-scrolled" },
    });
    return () => {
      hoverHandlers.forEach(({ link, enter, leave }) => {
        link.removeEventListener("mouseenter", enter);
        link.removeEventListener("mouseleave", leave);
      });
    };
  });
  return () => media.revert();
}
