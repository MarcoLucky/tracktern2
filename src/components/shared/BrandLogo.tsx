import Image from "next/image";

export function BrandLogo({ className, priority = false }: { className: string; priority?: boolean }) {
  return (
    <Image
      alt="TernSkool"
      className={`block object-contain ${className}`}
      height={698}
      priority={priority}
      src="/images/logo.svg"
      width={2294}
    />
  );
}
