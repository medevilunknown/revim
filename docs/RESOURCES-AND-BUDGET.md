# Resources and budget

Specification deliverable 12, for parts 11 to 13. The inventory, the free-text budget, cost records and scenarios exist. Everything marked **proposed** does not.

## Use what is there first

1. Compute it locally without AI. Revim's own questions work this way.
2. Use a tool, server or subscription the person already has.
3. Use an open-source tool or local model that fits the hardware.
4. Use credits before they expire.
5. Pay for a service when it costs less in total, including the person's time.

This order is a starting point. A managed service often beats self-hosting for a small team.

## Inventory (implemented)

**Revim: Show What This Computer Offers**, or `revim resources`. It reads the processor, memory, free disk space and system, and looks for the names of developer tools on the search path and local Ollama models.

- It starts no program, reads no account and sends nothing.
- It cannot see graphics memory, subscriptions, usage limits or cloud credits. People write those down in the Vision panel themselves.

## Cost records (implemented)

An amount is only useful with its origin. A record names what is paid for, the amount, the currency, what one amount buys, **the source and the date it was read there**, and who entered it. Provider, region, free allowance, minimum charge and the parts of the map it pays for are optional.

- Add one under **Costs** in the Vision panel, or let your agent suggest one. An agent's record is marked as suggested until a person approves it.
- `revim costs` and the agent tool `revim_costs` show the same records.
- Revim refuses an amount without a source or date, also when it reads a map file. Changing an amount asks for its new source and date.
- Revim cannot check that a source is right. Open it before you approve.
- Amounts are kept as exact text and never converted.
- Totals hold only approved amounts of one currency that recur each month or year or were paid once. Amounts from invoices and amounts worked out from assumptions get separate totals. Everything else is listed with the reason: a price for one unit, a share of another cost, another unit, an unknown amount, or a record nobody approved.
- Revim points out a bill recorded twice, an amount older than 90 days, and unknown amounts that make the real total higher.
- Records are saved in `architecture.revim`, so everyone who can read that file, or an exported page, can read them.

Every amount shown has one of these labels:

| Label | Meaning |
|---|---|
| Recorded | From an invoice or billing export |
| Price | What a provider asks for one unit. It is not spending |
| Allocated | A share of a recorded cost, with the rule used |
| Estimated | Price multiplied by an assumed amount |
| Forecast | An estimate for a future month |
| Unknown | Known to cost something. Shown as unknown, not as zero |

Allocated, estimated and forecast amounts must say how they were worked out. Records older than 90 days are shown as possibly out of date. Revim will not fetch prices by itself.

## Scenarios (implemented)

A scenario answers "what would it cost if". It holds quantities and no amounts: how many people, and how many units of each recorded price a month. A quantity can be for each person, and can be a range.

- Use **Try quantities** under **Costs** in the Vision panel, or let your agent suggest a scenario. `revim costs` and `revim_costs` show the results.
- Recorded monthly and yearly bills are part of each scenario unless you leave them out. To compare two providers, record both prices and make one scenario for each.
- The result shows every step with the source and date of its amount, and what twice as much of each quantity would add.
- **Lowest** appears only when one scenario costs less than each other one for every quantity in its range, in one currency, and nothing was left out.
- Units are read only when they are clear, such as "1,000 minutes" or "user per year". "1.000 minutes" is refused, because it means a thousand in some countries and one in others.
- A free allowance counts only when it reads like "10,000 minutes", in the unit of the price. A minimum charge counts only when it reads like "USD 5.00". Otherwise Revim says that it was not counted.

Limits: use is charged in proportion, so a provider that rounds up to full packages costs more. Prices that fall with volume and prices per hour of each server need their own records. Tax is not added. A scenario is as good as its quantities, which nobody measured.

## Worked example: live streaming

The [master artifact](REVIM-MASTER-ARTIFACT.html) has a calculator for the options researched in [research/live-streaming-costs.md](../research/live-streaming-costs.md). It is an illustration with prices from 2026-12-26, not a quotation.

The point it makes for an app that already uses PostgreSQL or Supabase: the database keeps accounts, follows, stream records and permission to watch. It does not carry video. Video needs a media service. Adding one does not mean replacing the database.

## When to change the architecture (proposed)

Suggest a change only when all four are recorded:

1. A requirement the present system cannot meet, with the measurement that shows it.
2. The cheapest change that would meet it, including configuration and an index.
3. The cost of moving: work, risk, and how to go back.
4. What gets worse.

Popularity is not a reason. Neither is expected growth without a number.
