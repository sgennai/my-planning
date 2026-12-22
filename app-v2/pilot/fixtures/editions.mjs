// The V3 pilot's briefings: made-up editions in the shape the three scheduled tasks write (the header, then
// the Markdown), standing in for Google Drive. No real briefing text. Every scheduled run from 9 to 23
// December 2026 has its edition, so Feed status and Publishing judge the days the pilot is about, not gaps.
// An edition is listed only once its publication time has passed on the server's clock (serve.mjs).

const FEEDS = {
  'enterprise-ai-challenge': { type: 'enterprise-ai-challenge', code: 'Challenge', at: '08:14', days: 'daily' },
  'enterprise-ai-sales-brief': { type: 'enterprise-ai-sales-brief', code: 'SalesBrief', at: '09:03', days: 'daily' },
  'customer-engagement-brief': { type: 'customer-engagement-brief', code: 'Engagement', at: '08:00', days: [1, 3, 5] },
};

const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const longDate = day => { const [y, m, d] = day.split('-').map(Number); return `${d} ${MONTH[m - 1]} ${y}`; };
const dayOfWeek = day => new Date(`${day}T12:00:00Z`).getUTCDay();

// December in Paris is UTC+1.
const instant = (day, hhmm, plusSeconds = 0) => new Date(Date.parse(`${day}T${hhmm}:00+01:00`) + plusSeconds * 1000).toISOString();

const AIC_TITLES = {
  '2026-12-09': 'The agent nobody can switch off',
  '2026-12-10': 'Pricing agents by the outcome',
  '2026-12-11': 'When the copilot writes the contract',
  '2026-12-12': 'A board asks for the AI inventory',
  '2026-12-13': 'Weekend: the vendor that changed its terms',
  '2026-12-14': 'Weekend: measuring time saved honestly',
  '2026-12-15': 'Who signs off an autonomous refund?',
  '2026-12-16': 'The model upgrade that broke a workflow',
  '2026-12-17': 'Agents in procurement, a first audit',
  '2026-12-18': 'Data residency meets the agent platform',
  '2026-12-19': 'Weekend: the pilot nobody measured',
  '2026-12-20': 'Weekend: training the reviewers',
  '2026-12-21': 'Who owns the agent register?',
  '2026-12-22': 'When an AI pilot stops paying for itself',
  '2026-12-23': 'Deflection that hides the call-backs',
};

function challengeBody(day, title) {
  if (day === '2026-12-22') {
    return `## Enterprise AI topic map

Strategy • ROI • Operating models • Customer service • Governance

**Relevant to today's challenge:** ROI • Operating models • Customer service

## Challenge

**An AI pilot that looked cheap per conversation becomes expensive once every answer needs a human review.**

A support team measured cost per conversation. When the review rate doubled after an incident, the savings disappeared, and no measure on the dashboard showed it.

## Business impact

Cost per conversation hides the review work behind each answer.

A wrong answer that sends the customer back to the phone costs more than the conversation saved.

## 3 approaches

**1. Measure cost per resolution**

Count the cost of a case resolved correctly, human review included.

**2. Track call-backs**

Measure how often a customer has to call again after an AI answer.

**3. Agree a review threshold**

Agree in advance the review rate at which the pilot pauses.

## What to listen for

- "The pilot is cheap per conversation."
- "We review a sample of the answers."

## Executive discovery questions

**Question for a CFO:**

"How does cost per resolution change if the review rate doubles?"

**Follow-up question:**

"Who decides when the pilot stops paying for itself?"

## Executive Vocabulary — 3 Terms to Remember

**1. Cost per resolution** — The full cost of a case resolved correctly, human review included.

**2. Review rate** — The share of AI answers a person checks before they reach the customer.

**3. Call-back rate** — How often a customer calls again after an answer.

**Use it in a conversation:**

"Before we scale the pilot, let's agree on cost per resolution and the review rate that would make us pause."`;
  }
  return `## Enterprise AI topic map

Strategy • Governance • Agentic AI • Operating models • ROI

**Relevant to today's challenge:** Governance • Operating models

## Challenge

**${title}.**

A made-up case for the V3 pilot: a team adopts an AI workflow faster than its owners can describe it.

## Business impact

Costs and risks grow where nobody is accountable.

## 3 approaches

**1. Name an owner**

Every workflow has one person who can stop it.

**2. Measure the outcome**

Count what is resolved, not what is processed.

**3. Review each quarter**

Retire what no longer pays for itself.

## Executive discovery questions

**Opening question:**

"Who would notice first if this workflow stopped tomorrow?"

**Follow-up question:**

"What would you measure before scaling it?"`;
}

function salesBody(day) {
  return `# Enterprise AI Sales Brief — ${longDate(day)}

## Relevant executive themes today

**Budgets • Vendor strategy • Customer service**

One development met today's significance threshold.

### Outcome pricing reaches support pilots

**What happened**

**Confirmed reporting — ${longDate(day)}:** A made-up vendor priced its support agents per resolved case. [Example News](https://example.com/news/outcome-pricing)

**Interpretation:** Pricing follows outcomes, so buyers will ask how a resolution is counted.

**Why it matters to me**

A better opening than model benchmarks.

**Executive question:** "How will we count a resolution before we sign?"

## What I should remember today

- Outcome pricing moves the debate to measurement.
- Review costs belong in the business case.
- A resolution has to be defined before it is priced.`;
}

function engagementBody(day) {
  return `# Enterprise Customer Engagement Brief

**Coverage: the days before ${longDate(day)} — new since the last edition**

## Executive take

One development cleared the threshold:

- A made-up platform connected its service agents to its CDP.

## 1. Service agents meet the customer profile

**Confirmed — ${longDate(day)}:** A made-up vendor opened a beta linking its service agents to customer profiles. [Example Vendor](https://example.com/vendor/service-agents)

**Interpretation — why it matters:** Personalised service needs consent the CDP can prove.

## Three customer questions worth asking

**Question 1:** "Which profile fields may an agent read?"

**Question 2:** "Who checks what it wrote back?"`;
}

const TOPICS = {
  'enterprise-ai-challenge': ['ROI', 'Operating models', 'Customer service'],
  'enterprise-ai-sales-brief': ['Budgets', 'Vendor strategy', 'Customer service'],
  'customer-engagement-brief': ['CDP', 'Customer service', 'Consent'],
};

function header(feedId, day, at, title) {
  return `---
schema_version: 1
content_type: "${FEEDS[feedId].type}"
edition_date: "${day}"
generated_at: "${day}T${at}:00+01:00"
title: "${title.replace(/"/g, '\\"')}"
topics: [${TOPICS[feedId].map(t => `"${t}"`).join(', ')}]
origin: "scheduled"
---
`;
}

function days(from, to) {
  const out = [];
  for (let t = Date.parse(`${from}T12:00:00Z`); t <= Date.parse(`${to}T12:00:00Z`); t += 86400000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

/** Every fixture edition: the Drive file, its text, and when it was published. */
export function fixtureEditions() {
  const out = [];
  for (const [feedId, f] of Object.entries(FEEDS)) {
    for (const day of days('2026-12-09', '2026-12-23')) {
      if (f.days !== 'daily' && !f.days.includes(dayOfWeek(day))) continue;
      const title = feedId === 'enterprise-ai-challenge' ? AIC_TITLES[day]
        : feedId === 'enterprise-ai-sales-brief' ? `Outcome pricing reaches support pilots — ${longDate(day)}`
          : `Service agents meet the customer profile — ${longDate(day)}`;
      const body = feedId === 'enterprise-ai-challenge' ? challengeBody(day, title)
        : feedId === 'enterprise-ai-sales-brief' ? salesBody(day) : engagementBody(day);
      const hhmm = f.at.replace(':', '');
      const id = `1Pilot${f.code}${day.replace(/-/g, '')}000000000000`;
      out.push({
        feedId,
        publishedAt: instant(day, f.at, 30),
        file: {
          id,
          name: `${day}_${hhmm}__${f.type}`,
          createdTime: instant(day, f.at, 30),
          modifiedTime: instant(day, f.at, 32),
          webViewLink: `https://docs.example/document/${id}`,
        },
        text: header(feedId, day, f.at, title) + body + '\n',
      });
    }
  }
  return out;
}
