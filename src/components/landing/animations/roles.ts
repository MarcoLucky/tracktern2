import { Flip, gsap } from "@/lib/gsap";

export function flipRoleCard(section: HTMLElement, state: ReturnType<typeof Flip.getState>) {
  const media = gsap.matchMedia(section);
  media.add("(prefers-reduced-motion: no-preference)", () => {
    Flip.from(state, { duration: 0.7, ease: "power3.inOut", nested: true });
    gsap.fromTo(section.querySelectorAll<HTMLElement>(".role-art, .role-details"), {
      opacity: 0,
      y: 12,
    }, {
      opacity: 1,
      y: 0,
      duration: 0.42,
      stagger: 0.07,
      ease: "power2.out",
      overwrite: true,
    });

    const image = section.querySelector<HTMLImageElement>(".role-art img");
    if (image) {
      gsap.fromTo(image, { scale: 1.03 }, {
        scale: 1,
        duration: 0.55,
        ease: "power2.out",
        overwrite: true,
      });
    }
  });
  return () => media.revert();
}
