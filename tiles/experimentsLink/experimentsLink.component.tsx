import { defineComponentSide, Link, useExtensionContext, useIsPreviewMode, useRoute } from '@mosetta/react';

interface ISidebar {
  base: string;
  compact: boolean;
  signedIn: boolean;
  pages: readonly { pattern: string }[];
}

export default defineComponentSide({
  extendsSlot: { target: 'workbench.sidebar.links' },
  defaultSettings() { return {}; },
  Component() {
    const sidebar = useExtensionContext<ISidebar>();
    const route = useRoute();
    if (useIsPreviewMode()) return <span>Experiments</span>;
    if (!sidebar?.signedIn) return null;
    const href = sidebar.base + '/experiments';
    if (!sidebar.pages.some(({ pattern }) => pattern === href)) return null;
    const active = route?.path === href;
    return (
      <Link href={href} data-test-id="workbench-nav-experiments"
            className={`workbench__nav-item${active ? ' workbench__nav-item--active' : ''}`}
            data-tooltip={sidebar.compact ? 'Open experiments' : undefined}
            aria-current={active ? 'page' : undefined}>
        <span className="workbench__nav-icon">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M8 14V9M8 9L3 4m5 5 5-5M2 7V3h4m4 0h4v4" stroke="currentColor"
                  fill="none" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <span className="workbench__nav-label">Experiments</span>
      </Link>
    );
  },
});
