# Lead Lens

**Every job post is a company telling you what it needs. Lead Lens works out which ones could be your next client.**

Lead Lens is an AI agent that scores and qualifies sales leads, end to end. Give it job posts from any
public source. For each one, it:

1. scores the role against the services a firm offers
2. decides whether the company behind it is a likely client
3. explains the verdict
4. writes the outreach email, ready to send

It is built for firms that provide outsourced finance and research support.

[![Lead Lens results page. Click to watch the 60-second demo.](media/results.png)](https://ishikasachdeva007.github.io/lead-lens-web/)

▶ **[Watch the 60-second demo](https://ishikasachdeva007.github.io/lead-lens-web/)**

## The story

Our commercial team qualified leads by hand: about 40 job posts a day, at 12 to 13.5 minutes each. The
idea of automating it had been in the pipeline for months when it came to me. My brief was to work out
the strategy and hand it over for someone else to build.

The hard part was never the code. It was the judgement. Two companies can post the same analyst job, and
only one of them is a likely client. Telling them apart means reading the company, the role and the
day-to-day work together, the way an experienced salesperson does.

I had worked that judgement out, and I wanted to build it too. So I made a working prototype on my own
laptop, with no coding background, and presented it as my proposal. That is the version you see here.

Once it was approved, I rebuilt it for our commercial team at the office, with more resources and tools
behind it, and their feedback made it sharper.

## Results

**The prototype**

| Version | What changed | Precision | Recall |
|---|---|---|---|
| First | Keywords only | 34% | 24% |
| Version 2 | AI decides | 63% | 92% |
| Version 13 | Fixed rules before the AI | 86% | 70% |
| Version 16 | Rules refined after testing | **88%** | **64%** |

*Precision: of the leads it flagged, how many were right. Recall: of the real leads, how many it found.
Test batches varied between versions.*

Version 2 found almost every lead but flagged too many wrong ones. I chose precision, because a wrong
email costs more trust than a missed lead.

**With the commercial team**

The team validated it on **499 different posts**, in batches. Corrections fell from 9 in a batch of 60 to 3
in a batch of 90. In the final batch of about 90 to 100 posts, the rebuilt version reached
**100% precision**: every lead it flagged was right.

**Against doing it by hand**

| | Lead Lens | By hand |
|---|---|---|
| Time per post | 9 to 17 seconds | 12 to 13.5 minutes |
| 40 posts | 6 to 12 minutes | 8 to 9 hours |
| Cost per post | About US$0.03 | About ₹75 of an analyst's time |

## How a post is decided

1. **Exclusion list.** Companies you don't want to contact are taken out by name.
2. **Match score.** Keywords (45%) and meaning (55%) show how close the role is to each service.
3. **Fixed rules.** Clear misfits, such as internships or retail banks, are ruled out without using AI.
4. **AI decision.** GPT-4o reads the rest using 17 written rules and 122 worked examples. It marks each
   one **Viable**, **Review** or **Not Viable**, with its confidence and its reason.

Every Viable lead gets an email draft. The only posts that need a person are the few in Review. Sending
stays manual by design, so you always choose who hears from you.

## How it learns

You can correct any verdict, whenever you want to, by saying what is wrong and why. The agent saves that as
an example and uses it on the next run. If it was highly confident, one correction won't change it, so a
single mistake can't retrain it.

![Correcting a result](media/correcting-a-result.png)

**Trial mode.** Mark a lead as TRIAL when you want to reach out without teaching the agent anything, for
example to test a new type of company. It still gets an email draft, but it is left out of the agent's
learning and accuracy figures.

## Four choices, and what each one cost

| Choice | Why | What it cost |
|---|---|---|
| **Fixed rules first, AI last** | Rules settle 17 to 28% of posts with no AI cost | More rules to maintain |
| **Precision before recall** | Trust is hard to win back after a wrong email | Some good leads are missed |
| **Rules and examples, not a trained model** | Every verdict can be traced and changed | A long prompt, about 11,500 tokens per post |
| **Drafts, not automatic sending** | You decide who gets an email | One last click per lead |

## What went wrong, and what I learned

- It couldn't tell **financial modelling from fashion modelling**. That is why it now reads the whole post,
  not single words.
- I started by vibe coding in Cursor before designing the system, which cost me rework. I now design first.
- My first rules reflected what I thought the team needed. Their validation showed me what they actually
  needed. I built the rules around that, and refined them further in the rebuild.

## Built with

Python, GPT-4o, sentence-transformers, React, FastAPI and SQLite, with Cursor and Claude as AI coding
assistants. Any model can be plugged in through `.env`, and results will vary with the model.

| Explore | What is in it |
|---|---|
| [Architecture](docs/Architecture.pdf) | How it decides, how it learns, and how the parts fit together |
| [`lead-lens-agent`](https://github.com/ishikasachdeva007/lead-lens-agent) | The brain: rules, examples and the AI step |
| `lead-lens-web` (this repository) | The website and the server behind it |
| [Setup guide](setup) | Step-by-step setup on any laptop or server |
| [Sample run](sample_data) | A saved run to explore in the website |

*Designed and built by Ishika Sachdeva.*
