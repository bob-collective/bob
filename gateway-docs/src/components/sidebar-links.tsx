import { ExternalLink } from 'lucide-react';
import { links } from '@/lib/shared';

export function LaunchAppButton() {
  return (
    <a
      href={links.launchApp}
      target="_blank"
      rel="noreferrer"
      className="flex w-full items-center justify-center gap-2 rounded-lg bg-fd-primary px-4 py-2.5 text-sm font-semibold text-fd-primary-foreground transition-colors hover:bg-fd-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-fd-ring"
    >
      Launch App
      <ExternalLink className="size-4 shrink-0" />
    </a>
  );
}

export function ChainDocsLink() {
  return (
    // Keep the chain link above the footer's icon/theme-switch bar.
    <div className="order-first mb-2">
      <a
        href={links.chainDocs}
        target="_blank"
        rel="noreferrer"
        className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
      >
        <ExternalLink className="size-4 shrink-0" />
        BOB chain docs
      </a>
    </div>
  );
}
