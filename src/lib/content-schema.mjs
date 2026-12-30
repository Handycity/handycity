import { z } from 'zod';
import { isWillhabenUrl } from './willhaben-links.mjs';
import { stempariLinks } from './kundenkarte.mjs';

/**
 * The single description of what the content store must contain.
 *
 * This replaces a hand-written validator that only covered part of the tree,
 * which is how fields with no consumer (and consumers with no field) drifted
 * apart. Every section a component reads is described here, so a workflow that
 * removes a key fails the build instead of rendering `undefined` to a customer.
 *
 * Kept in .mjs so the Node scripts and the Astro build share one copy;
 * src/lib/content-types.ts re-exports the inferred TypeScript types.
 */

const nonEmpty = (label) => z.string().trim().min(1, `${label} must not be empty`);

/** Links the owner may edit: absolute, mail/tel, or an in-page anchor. */
const linkish = z
  .string()
  .trim()
  .min(1)
  .refine(
    (value) => /^(https?:\/\/|mailto:|tel:|#|\/)/.test(value),
    'must start with https://, http://, mailto:, tel:, / or #'
  );

const iconName = nonEmpty('icon');

const hoursEntry = z.object({
  day: nonEmpty('day'),
  time: nonEmpty('time'),
  shortDay: nonEmpty('shortDay')
});

const cta = z.object({ text: nonEmpty('text'), href: linkish });

const site = z.object({
  title: nonEmpty('title'),
  description: nonEmpty('description'),
  url: linkish,
  locale: nonEmpty('locale'),
  language: nonEmpty('language')
});

const company = z.object({
  name: nonEmpty('name'),
  legalName: nonEmpty('legalName'),
  phone: nonEmpty('phone'),
  phoneDisplay: nonEmpty('phoneDisplay'),
  email: z.email(),
  address: z.object({
    street: nonEmpty('street'),
    city: nonEmpty('city'),
    zip: nonEmpty('zip'),
    country: nonEmpty('country')
  }),
  geo: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
  map: z.object({ placeUrl: linkish })
});

const hero = z.object({
  kicker: nonEmpty('kicker'),
  headline: nonEmpty('headline'),
  subheadline: nonEmpty('subheadline'),
  ctaPrimary: cta,
  ctaSecondary: cta,
  quickContactHeadline: nonEmpty('quickContactHeadline'),
  quickContactText: nonEmpty('quickContactText'),
  quickContactNote: nonEmpty('quickContactNote'),
  trustBadges: z.array(z.object({ text: nonEmpty('text') })).min(1)
});

const trustBar = z.object({
  googleLabel: nonEmpty('googleLabel'),
  googleHint: nonEmpty('googleHint'),
  items: z.array(z.object({
    title: nonEmpty('title'),
    text: nonEmpty('text'),
    icon: iconName
  })).min(1)
});

// `description` and `price` are currently rendered nowhere (ServicesHub shows
// only `name`). They stay required so the existing content keeps validating;
// see docs/CODE_REVIEW.md section 5.1 for the open decision.
const services = z.object({
  headline: nonEmpty('headline'),
  subheadline: nonEmpty('subheadline'),
  items: z.array(z.object({
    name: nonEmpty('name'),
    description: nonEmpty('description'),
    icon: iconName,
    price: z.string()
  })).min(1)
});

const trust = z.object({
  kicker: nonEmpty('kicker'),
  headline: nonEmpty('headline'),
  intro: nonEmpty('intro'),
  items: z.array(z.object({
    title: nonEmpty('title'),
    description: nonEmpty('description'),
    icon: iconName
  })).min(1)
});

const location = z.object({
  kicker: nonEmpty('kicker'),
  headline: nonEmpty('headline'),
  intro: nonEmpty('intro'),
  addressNote: nonEmpty('addressNote'),
  consentTitle: nonEmpty('consentTitle'),
  consentText: nonEmpty('consentText'),
  consentButton: nonEmpty('consentButton')
});

const contact = z.object({
  headline: nonEmpty('headline'),
  subheadline: nonEmpty('subheadline'),
  visitLabel: nonEmpty('visitLabel'),
  fields: z.array(z.object({
    name: nonEmpty('name'),
    label: nonEmpty('label'),
    type: z.enum(['text', 'email', 'tel', 'textarea']),
    required: z.boolean()
  })).min(1)
});

const reviews = z.object({
  headline: nonEmpty('headline'),
  googleUrl: linkish,
  averageRating: z.number().min(0).max(5),
  totalReviews: z.number().int().min(0),
  items: z.array(z.object({
    name: nonEmpty('name'),
    text: nonEmpty('text'),
    rating: z.number().min(1).max(5),
    date: nonEmpty('date').optional()
  }))
});

const priceEntry = z.object({
  brand: nonEmpty('brand'),
  device: nonEmpty('device'),
  repair: nonEmpty('repair'),
  price: nonEmpty('price'),
  pendingReview: z.literal(true).optional()
});

const calculator = z.object({
  headline: nonEmpty('headline'),
  subheadline: nonEmpty('subheadline'),
  prices: z.array(priceEntry).min(1),
  excludedPrices: z.array(priceEntry.pick({ brand: true, device: true, repair: true })).optional()
});

const geraeteRetterPraemie = z.object({
  headline: nonEmpty('headline'),
  subheadline: nonEmpty('subheadline'),
  description: nonEmpty('description'),
  highlights: z.array(nonEmpty('highlight')).min(1),
  bonusUrl: linkish,
  domainLabel: nonEmpty('domainLabel'),
  teaser: z.object({
    title: nonEmpty('title'),
    text: nonEmpty('text'),
    linkText: nonEmpty('linkText')
  }),
  ctaText: nonEmpty('ctaText'),
  ctaHref: linkish,
  steps: z.array(z.object({
    step: nonEmpty('step'),
    title: nonEmpty('title'),
    description: nonEmpty('description')
  })).min(1)
});

const willhabenUrl = (kind) => z.string().refine((value) => isWillhabenUrl(value, kind), `Invalid Willhaben ${kind} URL.`);

const willhaben = z.object({
  headline: nonEmpty('headline'),
  description: nonEmpty('description'),
  highlights: z.array(nonEmpty('highlight')).min(1),
  verifiedOn: z.string(),
  url: willhabenUrl('shop'),
  ctaText: nonEmpty('ctaText'),
  contactCtaText: z.string().optional(),
  offers: z.array(z.object({
    title: nonEmpty('title'),
    price: nonEmpty('price'),
    url: willhabenUrl('listing'),
    image: willhabenUrl('image'),
    imageAlt: nonEmpty('imageAlt'),
    listedAt: nonEmpty('listedAt'),
    storage: nonEmpty('storage'),
    unlocked: nonEmpty('unlocked'),
    condition: nonEmpty('condition'),
    delivery: nonEmpty('delivery'),
    note: z.string().optional()
  }))
});

const legalPage = z.object({
  headline: nonEmpty('headline'),
  content: nonEmpty('content')
});

/**
 * The loyalty card.
 *
 * The rules are structured rather than prose because three places must agree
 * on them: this page, the card the provider issues, and the provider's terms.
 * scripts/sync-stempari-campaign.mjs compares these fields with the live
 * campaign; prose could only be compared by guessing.
 *
 * `comparison` uses the words the terms use. "ab 25" includes 25,00 €,
 * "über 50" does not, so a 50,00 € purchase earns the lower tier. That
 * boundary is a promise to customers, so it is a field and not a rendering
 * detail.
 */
const stampCount = z.number().int().min(1).max(50);

const httpsUrl = z
  .string()
  .trim()
  .refine((value) => /^https:\/\//.test(value), 'must start with https://');

const kundenkarte = z.object({
  programName: nonEmpty('programName'),
  kicker: nonEmpty('kicker'),
  navLabel: nonEmpty('navLabel'),
  headline: nonEmpty('headline'),
  intro: nonEmpty('intro'),
  highlights: z.array(nonEmpty('highlight')).min(1).max(4),
  requirements: z.object({
    headline: nonEmpty('headline'),
    items: z.array(nonEmpty('item')).min(1)
  }),
  bonusHeadline: nonEmpty('bonusHeadline'),
  closingHeadline: nonEmpty('closingHeadline'),
  stampsRequired: stampCount,
  reward: nonEmpty('reward'),
  rulesHeadline: nonEmpty('rulesHeadline'),
  stampRules: z.array(z.object({
    comparison: z.enum(['ab', 'über']),
    amount: z.number().positive(),
    stamps: stampCount
  })).min(1),
  bonusRules: z.array(z.object({
    type: z.enum(['empfehlung', 'geburtstag']),
    label: nonEmpty('label'),
    note: nonEmpty('note'),
    stamps: stampCount
  })),
  wording: z.object({
    purchase: nonEmpty('purchase'),
    stamps: nonEmpty('stamps')
  }),
  stepsHeadline: nonEmpty('stepsHeadline'),
  steps: z.array(z.object({
    step: nonEmpty('step'),
    title: nonEmpty('title'),
    description: nonEmpty('description')
  })).min(1),
  card: z.object({
    caption: nonEmpty('caption'),
    namePlaceholder: nonEmpty('namePlaceholder'),
    codeHint: nonEmpty('codeHint'),
    labels: z.object({
      balance: nonEmpty('balance'),
      customer: nonEmpty('customer'),
      reward: nonEmpty('reward'),
      remaining: nonEmpty('remaining')
    })
  }),
  cta: z.object({
    join: nonEmpty('join'),
    terms: nonEmpty('terms'),
    selfService: nonEmpty('selfService')
  }),
  joinNote: nonEmpty('joinNote'),
  selfServiceNote: nonEmpty('selfServiceNote'),
  page: z.object({
    title: nonEmpty('title'),
    description: nonEmpty('description'),
    faqHeadline: nonEmpty('faqHeadline'),
    faqTopic: nonEmpty('faqTopic')
  }),
  links: z.object({
    join: httpsUrl,
    terms: httpsUrl,
    selfService: httpsUrl
  }),
  provider: z.object({
    name: nonEmpty('name'),
    campaignId: z.uuid()
  })
});

/**
 * Prose fields of the loyalty card that must not restate a number the rules
 * already carry. A headline saying "6 Stempel" keeps saying it after the owner
 * changes stampsRequired to 8, and the page then contradicts the card.
 */
const KUNDENKARTE_PROSE_FIELDS = [
  ['headline'],
  ['intro'],
  ['closingHeadline'],
  ['bonusHeadline'],
  ['requirements', 'headline'],
  ['joinNote'],
  ['selfServiceNote'],
  ['page', 'title'],
  ['page', 'description']
];
const STATED_RULE_NUMBER = /\d+(?:[.,]\d+)?\s*(?:Stempel|€|Euro)/i;

function checkKundenkarte(content, ctx) {
  const card = content.kundenkarte;

  const prose = [
    ...KUNDENKARTE_PROSE_FIELDS.map((path) => [path, path.reduce((node, key) => node[key], card)]),
    ...card.highlights.map((text, index) => [['highlights', index], text]),
    ...card.requirements.items.map((text, index) => [['requirements', 'items', index], text]),
    ...card.bonusRules.map((rule, index) => [['bonusRules', index, 'note'], rule.note]),
    ...card.steps.map((step, index) => [['steps', index, 'description'], step.description])
  ];
  for (const [path, text] of prose) {
    const match = text.match(STATED_RULE_NUMBER);
    if (match) {
      ctx.addIssue({
        code: 'custom',
        path: ['kundenkarte', ...path],
        message: `states "${match[0]}" in prose; the number belongs in stampsRequired, stampRules or bonusRules so the page cannot contradict the card`
      });
    }
  }

  // Tiers must read top to bottom as "more spent, more stamps". Anything else
  // is either a typo or a rule set no customer could predict.
  for (let index = 1; index < card.stampRules.length; index += 1) {
    const previous = card.stampRules[index - 1];
    const current = card.stampRules[index];
    if (current.amount <= previous.amount || current.stamps <= previous.stamps) {
      ctx.addIssue({
        code: 'custom',
        path: ['kundenkarte', 'stampRules', index],
        message: 'stamp rules must be ordered by rising amount, each earning more stamps than the one before'
      });
    }
  }

  const seenBonus = new Set();
  for (const [index, rule] of card.bonusRules.entries()) {
    if (seenBonus.has(rule.type)) {
      ctx.addIssue({
        code: 'custom',
        path: ['kundenkarte', 'bonusRules', index, 'type'],
        message: `duplicate bonus rule "${rule.type}"`
      });
    }
    seenBonus.add(rule.type);
  }

  const expected = card.provider.name.toLowerCase() === 'stempari' ? stempariLinks(card.provider.campaignId) : null;
  for (const [key, url] of Object.entries(card.links)) {
    if (expected ? url !== expected[key] : !url.includes(card.provider.campaignId)) {
      ctx.addIssue({
        code: 'custom',
        path: ['kundenkarte', 'links', key],
        message: `must point to the ${key} page for the configured campaign`
      });
    }
  }

  const topical = content.faq.items.filter((item) => item.topic === card.page.faqTopic);
  if (!topical.length) {
    ctx.addIssue({
      code: 'custom',
      path: ['kundenkarte', 'page', 'faqTopic'],
      message: `no FAQ item has topic "${card.page.faqTopic}", so /kundenkarte would show an empty FAQ`
    });
  }
}

export const contentSchema = z
  .object({
    site,
    company,
    hours: z.array(hoursEntry).min(1),
    social: z.object({ willhaben: willhabenUrl('shop').optional() }).catchall(linkish),
    hero,
    trustBar,
    services,
    brands: z.object({
      headline: nonEmpty('headline'),
      items: z.array(nonEmpty('brand')).min(1)
    }),
    trust,
    process: z.object({
      headline: nonEmpty('headline'),
      steps: z.array(z.object({
        step: nonEmpty('step'),
        title: nonEmpty('title'),
        description: nonEmpty('description'),
        icon: iconName
      })).min(1)
    }),
    location,
    contact,
    reviews,
    calculator,
    geraeteRetterPraemie,
    willhaben,
    faq: z.object({
      headline: nonEmpty('headline'),
      items: z.array(z.object({
        question: nonEmpty('question'),
        answer: nonEmpty('answer'),
        // Lets a subpage show the questions that concern it (e.g. /kundenkarte)
        // while the homepage keeps rendering every item.
        topic: z.string().trim().min(1).optional()
      }))
    }),
    kundenkarte,
    impressum: legalPage,
    datenschutz: legalPage
  })
  .superRefine((content, ctx) => {
    // Cross-field rules Zod cannot express structurally.
    const seenService = new Set();
    for (const [index, item] of content.services.items.entries()) {
      const key = item.name.trim().toLowerCase();
      if (seenService.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: ['services', 'items', index, 'name'],
          message: `duplicate service name "${item.name}"`
        });
      }
      seenService.add(key);
    }

    const seenPrice = new Set();
    for (const [index, item] of content.calculator.prices.entries()) {
      const key = [item.brand, item.device, item.repair]
        .map((part) => part.trim().toLowerCase())
        .join('::');
      if (seenPrice.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: ['calculator', 'prices', index],
          message: `duplicate price entry ${item.brand} / ${item.device} / ${item.repair}`
        });
      }
      seenPrice.add(key);
    }

    checkKundenkarte(content, ctx);
  });

/**
 * @returns {string[]} human-readable errors, empty when the content is valid.
 */
export function collectContentErrors(content) {
  const result = contentSchema.safeParse(content);
  if (result.success) return [];

  return result.error.issues.map((issue) => {
    const path = issue.path.length ? issue.path.join('.') : '(root)';
    return `${path}: ${issue.message}`;
  });
}
