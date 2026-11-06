# Free Money / footer indexability audit

Local build audit, 5 November 2026. Run `npm run build:check` followed by
`npm run check:free-money-seo` to reproduce.

## Findings and changes
- Added `/free-money`, an approximately 1,900-word public referral guide with
  KSh/USD examples, 15% recurring-purchase rules, privacy, rounding, refund and
  payout limitations. No guaranteed income, instant withdrawal or signup bonus.
  Policy: add payout details at KSh 300; request at KSh 3,000 through M-Pesa
  or bank transfer, subject to review. Transfers are not automatic.
- Shared editorial data feeds React and prerendered HTML; full guide is readable
  without JavaScript. Includes canonical, title/description/keywords, robots,
  Open Graph/Twitter tags, visible FAQs and matching FAQ structured data.
- Added route, page metadata mapping, breadcrumb label, sitemap definition and
  a footer link. No private user/referral data appears in public HTML.
- Footer navigation used buttons. Changed navigation to real router links with
  hrefs, preserving targets and newsletter actions. Existing navigation tests
  now assert links rather than buttons; social tests still pin configured URLs.
- Company/support pages (About, Careers, Press, Contact, Advertise, Partners,
  Help, Terms, Privacy, Cookies, Accessibility) all have self-canonical,
  indexable build HTML and sitemap entries. Sports footer destinations also pass.
- Basketball Center and NFL Center remain noindex and outside the sitemap:
  these aliases duplicate the base hubs. Did not enable indexing for duplicate
  aliases or private account/referral dashboards.
- Long guide sections remain in the lazy route, not the global entry bundle.
  Existing bundle ceilings are unchanged and pass.

## Limits
These checks establish indexability of the generated site, not actual Google
indexing. No production deployment, live HTTPS/robots response, Search Console
inspection, or sitemap submission was performed. Search engines decide whether
and when to index a URL. Supabase referral migrations and payout operations are
separate from this public guide and have not been deployed by this work.
