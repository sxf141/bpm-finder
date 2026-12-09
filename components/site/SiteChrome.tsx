"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Footer, Header } from "@/components/Layout";
import type { SiteConfig } from "@/lib/site-config";

const MENU_LABEL = "菜单";

/** The brand mark: the four-beat ruler logo beside the site's name. */
function Brand({ config }: { config: SiteConfig }) {
  return (
    <Link className="brand" href="/" aria-label={config.brandName}>
      {config.brandLogo ? (
        <img className="brand-logo" src={config.brandLogo} alt="" width={30} height={30} />
      ) : (
        <img src="/brand/logo.svg" alt="" width={30} height={30} />
      )}
      <span>{config.brandName}</span>
    </Link>
  );
}

/** The site's shared header: brand, the short nav row with aria-current, at its right end the phone menu. */
export function SiteHeader({ config }: { config: SiteConfig }) {
  const currentPath = usePathname();
  const links = (config.nav ?? []).map((item) => (
    <Link key={item.href} href={item.href} aria-current={currentPath === item.href ? "page" : undefined}>
      {item.label}
    </Link>
  ));
  return (
    <Header brand={<Brand config={config} />} links={<>{links}</>} menuLabel={MENU_LABEL} />
  );
}

/** The site's shared footer: the config's link groups, then the small print with the owner's note. */
export function SiteFooter({ config }: { config: SiteConfig }) {
  const year = new Date().getFullYear();
  return (
    <Footer
      smallprint={
        <>
          <p>
            © {year} {config.brandName}
          </p>
          {config.footerNote ? <p className="quiet">{config.footerNote}</p> : null}
        </>
      }
    >
      {(config.footerGroups ?? []).map((g) => (
        <div key={g.title} className="ss-footer-group">
          <h2>{g.title}</h2>
          <ul>
            {g.links.map((l) => (
              <li key={l.href}>
                <Link href={l.href}>{l.label}</Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </Footer>
  );
}
