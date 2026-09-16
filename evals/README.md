# Parser eval

Nine real enquiries, graded against what the rep actually quoted.

The corpus is deliberately not in git: it is customer RFQs with contact details
and live pricing. It lives in `enquiries-local/eval/` (gitignored):

```
cases.json          the enquiries and the expected answers
*.jpeg              the three enquiries that arrived as photos
digest.txt          the catalogue digest to send (regenerate when prices change)
out/<label>/        saved runs
```

## Running it

A preview deployment is the unit of test, because the prompt and the model live
on the server: whatever that deployment serves is what gets measured.

```bash
# 1. deploy the prompt/model you want to measure (preview, never production)
vercel deploy --yes                                        # current default model
vercel deploy --yes --env PARSE_MODEL=claude-haiku-4-5-20251001

# 2. run the corpus against it (bare host = protected preview, via `vercel curl`)
python3 evals/run.py primepipes-abc123-....vercel.app haiku-v5
python3 evals/run.py https://primepipes.vercel.app prod        # production

# 3. grade every saved run, or named ones
npx vitest run evals/score.test.ts
EVAL_RUNS=haiku-v5,sonnet-v5 npx vitest run evals/score.test.ts
```

Regenerate `digest.txt` after a price-list change — the digest is what the model
reads, so a stale one measures the wrong catalogue.

## How a line is graded

Each parsed line goes through the real `resolveLine()`, and is graded on where
it lands — not on whether its fields match a string:

| Grade | Meaning |
|---|---|
| `hit` | resolved to a catalogue row the rep actually quoted |
| `pick` | ambiguous, with the right row among the candidates — the rep chooses, which is the screen working as intended |
| `miss` | gave up on something we do stock, or withheld a field it had |
| `WRONG` | confidently resolved to a row the rep did not quote, or confidently quoted something we don't stock |

`hit + pick` is the useful number. **`WRONG` is the one to drive to zero**: it is
the only grade that can put a wrong price in front of a customer, and the review
screen's confirm tick is the last thing standing between it and a quote.

Run-to-run variation is real — the same prompt and model scored 91% and 96% on
consecutive runs. Treat a difference under about 5 points, or one or two WRONGs,
as noise, and rerun before believing it.

## Adding a case

Take a real enquiry and the quote that answered it. The quote's line prices
identify the catalogue row beyond doubt: a category's discount is a single
percentage, so if every line divides to the same fraction of list price, the
rows are right. Then write the expected answer per line:

- `any`: catalogue rows that would be a correct match (matched on any subset of
  category / family / sizeMM / sizeInch / spec)
- `none: true`: nothing we sell serves this line — quoting it is a WRONG
- `allow_none`: either answering or declining is defensible
- `allow_any`: rows that are acceptable but were not what the rep chose
