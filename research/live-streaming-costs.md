# Live streaming for a social app

**Status:** complete for prices on 2026-12-26. An illustration, not a quotation.

## Question

An app already uses PostgreSQL or Supabase. What does live video need in addition, and what drives its cost?

## Findings

The database keeps the stream record, who may watch, and follows. Row-level security decides who gets a permission to watch. It never carries the video.

| Option | Price facts | Source |
|---|---|---|
| Cloudflare Stream | $5 per 1,000 minutes stored each month, paid in advance. $1 per 1,000 minutes delivered. Sending in and encoding are free | [Pricing](https://developers.cloudflare.com/stream/pricing/) |
| AWS IVS, low latency | Input per hour: $0.20 basic, $0.85 advanced HD, $2.00 standard. Output per viewer hour in North America, first 10,000 hours: $0.0360 SD, $0.0720 HD, $0.1440 full HD | [Pricing](https://aws.amazon.com/ivs/pricing/) |
| LiveKit Cloud | Free: 5,000 WebRTC minutes and 50 GB. Ship, from $50 a month: 150,000 minutes then $0.0005, 250 GB then $0.12 per GB | [Pricing](https://livekit.com/pricing) |
| MediaMTX, SRS, LiveKit on your own server | Software is free (MIT, MIT, Apache-2.0). Server, traffic and your time are not | Repositories |
| Supabase, for the data | Free: 500 MB database, 5 GB traffic, paused after a week without use. Pro from $25: 8 GB, 250 GB traffic then $0.09 per GB | [Pricing](https://supabase.com/pricing) |

**Viewer hours decide the cost.** Ten hours of streaming watched by two people is cheap everywhere. The same ten hours watched by 5,000 people is not.

## Relevance and proposed use

This is the test case for cost records: units differ (minutes, hours, gigabytes), so a comparison needs stated assumptions. The calculator in the master artifact uses these figures and shows each assumption.

**Alternatives:** recorded video instead of live, which removes most of the difficulty. Ask whether the requirement really needs live.

**Risks:** prices change and differ by region. Taxes, support, moderation and copyright claims are not included. **Licensing:** see the table.

**Limitations:** no service was used or measured. Delay, quality and reliability were not compared. Volume discounts are ignored.

**Validated when:** a small stream has run on two options and the invoice matches the estimate within 20 percent. That costs money and has not been approved.
