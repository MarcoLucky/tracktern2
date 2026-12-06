import { gsap } from "@/lib/gsap";

export function animateWorkflow(section: HTMLElement) {
  const media = gsap.matchMedia(section);
  media.add("(min-width: 768px) and (prefers-reduced-motion: no-preference)", () => {
    const path = section.querySelector<SVGPathElement>("[data-workflow-path]");
    const nodes = section.querySelectorAll("[data-workflow-node]");
    if (path) {
      const length = path.getTotalLength();
      gsap.set(path, { strokeDasharray: length, strokeDashoffset: length });
      gsap.to(path, {
        strokeDashoffset: 0,
        ease: "none",
        scrollTrigger: { trigger: section, start: "top 75%", end: "bottom 70%", scrub: 1 },
      });
    }
    nodes.forEach((node, index) => {
      gsap.fromTo(node, { opacity: 0.35, scale: 0.88 }, {
        opacity: 1,
        scale: 1,
        scrollTrigger: {
          trigger: section,
          start: `top+=${index * 80} 70%`,
          end: `top+=${index * 80 + 120} 55%`,
          scrub: true,
        },
      });
    });
  });
  media.add("(max-width: 767px) and (prefers-reduced-motion: no-preference)", () => {
    const track = section.querySelector<HTMLElement>(".workflow-track");
    if (track) {
      gsap.fromTo(track, { "--workflow-line-progress": 0 }, {
        "--workflow-line-progress": 1,
        ease: "none",
        scrollTrigger: {
          trigger: track,
          start: "top 80%",
          end: "bottom 80%",
          scrub: 1,
        },
      });
    }

    const nodes = section.querySelectorAll("[data-workflow-node]");
    nodes.forEach((node) => {
      gsap.fromTo(node, { opacity: 0.35, scale: 0.88 }, {
        opacity: 1,
        scale: 1,
        scrollTrigger: {
          trigger: node,
          start: "top 80%",
          end: "top 55%",
          scrub: true,
        },
      });
    });
  });
  return () => media.revert();
}
