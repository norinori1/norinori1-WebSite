"use client";

import Image from "next/image";
import Link from "next/link";
import { trackEvent } from "@/lib/analytics";
import PlatformIcon, { type IconName } from "@/components/PlatformIcon";

// label はリンク目的が分かる文言（アクセシビリティ）、
// platform は計測イベント social_link_click の従来値を維持する。
const socialLinks: { label: string; platform: string; url: string; icon: IconName }[] = [
  {
    label: "Xでフォロー（@norinori1_）",
    platform: "X (Twitter)",
    url: "https://x.com/norinori1_",
    icon: "x",
  },
  { label: "GitHub", platform: "GitHub", url: "https://github.com/norinori1", icon: "github" },
  { label: "itch.io", platform: "itch.io", url: "https://norinori1.itch.io", icon: "itchio" },
];

function RssIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M4 11a9 9 0 0 1 9 9" />
      <path d="M4 4a16 16 0 0 1 16 16" />
      <circle cx="5" cy="19" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

const navLinks = [
  { name: "About", href: "/about" },
  { name: "Works", href: "/works" },
  { name: "News", href: "/news" },
];

export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container footer-grid">
        <section className="footer-brand">
          <Image src="/norinori1-icon.svg" alt="" width={56} height={56} aria-hidden="true" />
          <h3>norinori1</h3>
          <p>
            Unity・Roblox・Scratch を中心に、ゲームと開発ツールをつくっています。
          </p>
        </section>

        <section>
          <h4>Navigation</h4>
          <ul>
            {navLinks.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() =>
                    trackEvent("footer_link_click", { link_text: item.name.toLowerCase() })
                  }
                >
                  {item.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h4>Follow</h4>
          <ul>
            {socialLinks.map((item) => (
              <li key={item.platform}>
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    trackEvent("social_link_click", {
                      platform: item.platform,
                      event_category: "outbound",
                    })
                  }
                >
                  <PlatformIcon name={item.icon} size={16} />
                  {item.label}
                </a>
              </li>
            ))}
            <li>
              <a
                href="/feed.xml"
                onClick={() =>
                  trackEvent("rss_link_click", {
                    link_url: "/feed.xml",
                    event_category: "follow",
                  })
                }
              >
                <RssIcon />
                RSSフィードでNewsを購読
              </a>
            </li>
          </ul>
        </section>
      </div>
      <p className="copyright">© 2026 norinori1</p>
    </footer>
  );
}
