import {useEffect} from 'react';
import {Link} from 'react-router';
import {PageShell} from '../components/ui/PageShell';
import {FREE_MONEY_FAQS,FREE_MONEY_META,FREE_MONEY_SECTIONS} from '../data/freeMoneyGuide';
import {setPageMeta} from '@/utils/seoMeta';

export default function FreeMoney(){
 useEffect(()=>{setPageMeta('freeMoney');},[]);
 return <PageShell title={FREE_MONEY_META.heading} subtitle={FREE_MONEY_META.intro}>
  <aside aria-label="Referral programme availability" className="rounded-xl border border-border bg-card p-5 text-sm leading-7 text-foreground">
   <strong>Before you start:</strong> Add payout details at KSh 300; request a payout from KSh 3,000 via M-Pesa or bank transfer. Requests require review and backend activation. Transfers are not automatic, and pending commission is not cash already paid to you.
  </aside>
  <nav aria-label="On this page" className="rounded-xl border border-border bg-card p-5">
   <h2 className="mb-3 text-lg font-semibold text-foreground">Your referral earning guide</h2>
   <ol className="grid list-inside list-decimal gap-3 text-sm sm:grid-cols-2">{FREE_MONEY_SECTIONS.map(section=><li key={section.id}><a className="text-accent underline underline-offset-4" href={`#${section.id}`}>{section.title}</a></li>)}</ol>
  </nav>
  {FREE_MONEY_SECTIONS.map(section=><section key={section.id} id={section.id} className="scroll-mt-24">
   <h2 className="mb-4 text-2xl font-semibold text-foreground">{section.title}</h2>
   <div className="space-y-4 text-base leading-8 text-text-secondary">{section.paragraphs.map(paragraph=><p key={paragraph}>{paragraph}</p>)}</div>
  </section>)}
  <section aria-labelledby="free-money-faq">
   <h2 id="free-money-faq" className="mb-4 text-2xl font-semibold text-foreground">Frequently asked questions</h2>
   <div className="space-y-3">{FREE_MONEY_FAQS.map(faq=><details key={faq.question} className="rounded-xl border border-border bg-card p-4"><summary className="cursor-pointer font-semibold text-foreground">{faq.question}</summary><p className="mt-3 leading-7 text-text-secondary">{faq.answer}</p></details>)}</div>
  </section>
  <section className="rounded-xl border border-border bg-card p-6">
   <h2 className="text-xl font-semibold text-foreground">Explore your account and referral tools</h2>
   <div className="mt-4 flex flex-wrap gap-3">{[['/premium','Open Premium & referral dashboard'],['/subscription','View your Premium Pass'],['/settings','Account & invite link'],['/help','Help Center'],['/contact','Contact support']].map(([to,label])=><Link key={to} to={to} className="inline-flex min-h-11 items-center rounded-lg border border-border px-4 py-2 text-sm font-semibold text-accent hover:bg-surface-raised">{label}</Link>)}</div>
  </section>
 </PageShell>;
}
