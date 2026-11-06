import React from 'react';
import {afterEach,describe,expect,it} from 'vitest';
import {cleanup,render,screen} from '@testing-library/react';
import {MemoryRouter} from 'react-router';
import FreeMoney from './FreeMoney';
import {FREE_MONEY_FAQS,FREE_MONEY_META,FREE_MONEY_SECTIONS} from '../data/freeMoneyGuide';
import {SEO_PAGE_DEFINITIONS} from '@/utils/seoPages';
import {generateSitemap} from '@/utils/sitemapGenerator';
import {SITE_URL} from '@/utils/siteUrl';
import routesSource from '../routes.tsx?raw';
afterEach(cleanup);
describe('Free Money referral guide',()=>{
 it('publishes long-form guide copy with clear headings and accurate examples',()=>{
  render(<MemoryRouter><FreeMoney/></MemoryRouter>);
  expect(screen.getByRole('heading',{level:1,name:FREE_MONEY_META.heading})).toBeTruthy();
  for(const section of FREE_MONEY_SECTIONS){
   expect(screen.getByRole('heading',{level:2,name:section.title})).toBeTruthy();
   for(const paragraph of section.paragraphs)expect(screen.getByText(paragraph)).toBeTruthy();
  }
  expect(FREE_MONEY_SECTIONS.flatMap(section=>section.paragraphs).join(' ').split(/\s+/).length).toBeGreaterThan(1500);
  expect(screen.getAllByText(/Ten such purchases record USD 1.40/).length).toBeGreaterThan(0);
  expect(screen.getAllByText(/Cash withdrawals and automatic payouts are not available yet/).length).toBeGreaterThan(0);
 });
 it('keeps public copy identical to the prerender definition and the FAQ schema',()=>{
  const page=SEO_PAGE_DEFINITIONS['/free-money'];
  expect(page.sections).toEqual(FREE_MONEY_SECTIONS);expect(page.faqs).toEqual(FREE_MONEY_FAQS);
  render(<MemoryRouter><FreeMoney/></MemoryRouter>);
  expect(document.title).toBe(FREE_MONEY_META.title);
  expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(FREE_MONEY_META.description);
  expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(`${SITE_URL}/free-money`);
  expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('index, follow');
  expect(document.querySelector('meta[property="og:title"]')?.getAttribute('content')).toBe(FREE_MONEY_META.title);
  expect(document.querySelector('meta[name="twitter:card"]')?.getAttribute('content')).toBe('summary_large_image');
  const schemas=[...document.querySelectorAll('script[type="application/ld+json"]')].map(node=>JSON.parse(node.textContent!));
  expect(JSON.stringify(schemas)).toContain('FAQPage');
 });
 it('has a reachable lazy route, useful internal links, and sitemap inclusion',()=>{
  render(<MemoryRouter><FreeMoney/></MemoryRouter>);
  expect(routesSource).toContain('path: "free-money"');
  expect(generateSitemap()).toContain(`<loc>${SITE_URL}/free-money</loc>`);
  for(const href of ['/premium','/subscription','/settings','/help','/contact'])expect(document.querySelector(`a[href="${href}"]`)).toBeTruthy();
  for(const section of FREE_MONEY_SECTIONS)expect(document.getElementById(section.id)).toBeTruthy();
 });
});
