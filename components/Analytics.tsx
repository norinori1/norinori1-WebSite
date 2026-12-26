"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { trackEvent, trackPageView } from "@/lib/analytics";

const GA_ID = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;

const SCROLL_MILESTONES = [25, 50, 75, 90];

export default function Analytics() {
  const pathname = usePathname();

  // SPA ページビュー: 初回表示とルート変更ごとに1回。
  // gtag.js 未読込でも lib/analytics が dataLayer キューへ積むため、
  // 初回 page_view が落ちない（同一パス再renderの重複もそちらで防止）。
  useEffect(() => {
    if (!GA_ID || !pathname) return;
    trackPageView(pathname);
  }, [pathname]);

  // スクロール深度トラッキング: パスが変わるたびにリセット
  useEffect(() => {
    if (!GA_ID) return;

    const fired = new Set<number>();

    function handleScroll() {
      const scrollTop = window.scrollY;
      const docHeight =
        document.documentElement.scrollHeight - window.innerHeight;
      if (docHeight <= 0) return;

      const percent = Math.round((scrollTop / docHeight) * 100);

      for (const milestone of SCROLL_MILESTONES) {
        if (percent >= milestone && !fired.has(milestone)) {
          fired.add(milestone);
          trackEvent("scroll_depth", {
            percent_scrolled: milestone,
            page_path: pathname,
            event_category: "engagement",
          });
        }
      }
    }

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [pathname]);

  return null;
}
