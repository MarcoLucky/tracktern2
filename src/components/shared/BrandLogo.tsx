import Image from "next/image";

export function BrandLogo({ className, priority = false }: { className: string; priority?: boolean }) {
  return (
    <Image
      alt="Ternify"
      className={`block object-contain ${className}`}
      height={698}
      priority={priority}
      src="/images/Logo.png"
      width={2294}
    />
  );
}
