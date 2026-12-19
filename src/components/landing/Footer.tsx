import Image from "next/image";
import Link from "next/link";
import { LandingIcon } from "./Icon";

export function Footer() {
  return (
    <footer className="landing-footer">
      <div className="landing-container footer-content">
        <div className="footer-brand">
          <Link aria-label="TernSkool home" href="#home">
            <Image alt="" height={32} src="/images/logo.svg" width={142} />
          </Link>
          <p>An OJT and practicum monitoring system for interns and educators.</p>
        </div>
        <div className="footer-column">
          <h2>Quick Links</h2>
          <Link href="#home">Home</Link><Link href="#features">Features</Link>
          <Link href="#how-it-works">How It Works</Link><Link href="#faqs">FAQs</Link>
        </div>
        <div className="footer-column">
          <h2>Resources</h2>
          <span>User Guide</span><Link href="/privacy">Privacy Policy</Link><Link href="/terms">Terms of Service</Link>
        </div>
        <div className="footer-column footer-socials">
          <h2>Connect With Us</h2>
          <div aria-hidden="true" className="footer-social-icons">
            <span><LandingIcon name="mail" /></span>
            <span><LandingIcon name="facebook" /></span>
            <span><LandingIcon name="github" /></span>
            <span><LandingIcon name="youtube" /></span>
          </div>
        </div>
      </div>
    </footer>
  );
}
