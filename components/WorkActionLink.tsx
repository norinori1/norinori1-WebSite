"use client";

import type { ReactNode } from "react";
import { trackEvent } from "@/lib/analytics";

type Props = {
  href: string;
  className?: string;
  workSlug: string;
  workTitle: string;
  /** Destination service label, e.g. "itch.io" / "unityroom" (see lib/work-links). */
  service: string;
  children: ReactNode;
};

/**
 * External store/play link on a work detail page.
 * Sends the same `platform_link_click` event as the home Platforms cards,
 * with work parameters added so store clicks can be broken down per work.
 */
export default function WorkActionLink({
  href,
  className,
  workSlug,
  workTitle,
  service,
  children,
}: Props) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      onClick={() =>
        trackEvent("platform_link_click", {
          platform_name: service,
          service,
          platform: service,
          work_slug: workSlug,
          work_title: workTitle,
          link_url: href,
          link_location: "work_detail",
          event_category: "outbound",
        })
      }
    >
      {children}
    </a>
  );
}
