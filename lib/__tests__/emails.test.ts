import { describe, expect, it } from 'vitest';
import { contactLinks, domainOf, extractEmails, isSocial } from '@/lib/emails';

describe('extractEmails', () => {
  it('reads mailto links and plain text, lowercased and unique', () => {
    expect(extractEmails('<a href="mailto:Info@Acme.com?subject=hi">x</a> sales@acme.com info@acme.com', 'acme.com'))
      .toEqual(['info@acme.com', 'sales@acme.com']);
  });
  it('drops asset filenames and placeholder/vendor domains', () => {
    expect(extractEmails('logo@2x.png a@sentry.io user@example.com x@wixpress.com y@sentry-next.wixpress.com', 'acme.com')).toEqual([]);
  });
  it('strips url-encoding and unicode-escape prefixes', () => {
    expect(extractEmails('%20info@acme.com \\u003ehello@acme.com', 'acme.com')).toEqual(['info@acme.com', 'hello@acme.com']);
  });
  it('puts same-domain emails first', () => {
    expect(extractEmails('a@gmail.com b@acme.com', 'acme.com')).toEqual(['b@acme.com', 'a@gmail.com']);
  });
  it('decodes html entities', () => {
    expect(extractEmails('&#105;nfo&#64;acme.com', 'acme.com')).toEqual(['info@acme.com']);
  });
  it('treats subdomain emails as same-domain', () => {
    expect(extractEmails('a@gmail.com x@mail.acme.com', 'acme.com')).toEqual(['x@mail.acme.com', 'a@gmail.com']);
  });
});

describe('contactLinks', () => {
  it('returns same-origin contact-like links only', () => {
    expect(contactLinks('<a href="/contact-us">Contact</a><a href="https://other.com/contact">x</a><a href="/blog">b</a>', 'https://acme.com/'))
      .toEqual(['https://acme.com/contact-us']);
  });
  it('matches on link text and caps at 3', () => {
    const html = '<a href="/a">About us</a><a href="/b">Our Team</a><a href="/c">Get in touch</a><a href="/d">Impressum</a>';
    expect(contactLinks(html, 'https://www.acme.com')).toEqual(['https://www.acme.com/a', 'https://www.acme.com/b', 'https://www.acme.com/c']);
  });
  it('ignores mailto/tel/hash links', () => {
    expect(contactLinks('<a href="mailto:a@b.com">contact</a><a href="#contact">contact</a>', 'https://acme.com')).toEqual([]);
  });
});

describe('domainOf / isSocial', () => {
  it('strips www and handles bad urls', () => {
    expect(domainOf('https://www.Acme.com/x')).toBe('acme.com');
    expect(domainOf('not a url')).toBe('');
  });
  it('detects social profiles', () => {
    expect(isSocial('https://www.facebook.com/acme')).toBe(true);
    expect(isSocial('https://linktr.ee/acme')).toBe(true);
    expect(isSocial('https://wa.me/123')).toBe(true);
    expect(isSocial('https://acme.com')).toBe(false);
  });
});

describe('extractEmails keeps real addresses intact (review I2)', () => {
  it('does not strip a leading 20 or 3e that belongs to the address', () => {
    expect(extractEmails('3esolutions@3esolutions.com 2020events@x.com', '3esolutions.com')).toEqual(['3esolutions@3esolutions.com', '2020events@x.com']);
  });
  it('still decodes escaped prefixes', () => {
    expect(extractEmails('\u003einfo@acme.com %3Esales@acme.com \x3ehelp@acme.com &gt;team@acme.com', 'acme.com'))
      .toEqual(['info@acme.com', 'sales@acme.com', 'help@acme.com', 'team@acme.com']);
  });
});
