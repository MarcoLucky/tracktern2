import Link from "next/link";
import type { AnchorHTMLAttributes, ReactNode } from "react";

type ButtonProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  href: string;
  appearance?: "primary" | "outline" | "light";
  children: ReactNode;
};

export function Button({ appearance = "primary", children, className = "", ...props }: ButtonProps) {
  return (
    <Link
      className={`landing-button landing-button--${appearance} ${className}`}
      {...props}
    >
      {children}
    </Link>
  );
}
