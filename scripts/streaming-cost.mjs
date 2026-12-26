// Monthly live-streaming estimate. Prices were read on 2026-12-26; sources are in research/live-streaming-costs.md.
export const PRICES_CHECKED = "2026-12-26";

/** Every number a person can change, with a start value for a small app. */
export const DEFAULTS = { hours: 20, viewers: 25, kept: 5, megabits: 2.5, serverPrice: 20, trafficPrice: 0.05 };

/** Returns one row per option. Amounts are US dollars a month, before tax. */
export function streamingCost({ hours, viewers, kept, megabits, serverPrice, trafficPrice }) {
  const viewerHours = hours * viewers;
  const deliveredGb = viewerHours * 3600 * megabits / 8 / 1000;
  const cloudflare = [["Delivered minutes", viewerHours * 60 / 1000 * 1], ["Stored minutes", kept * 60 / 1000 * 5]];
  const ivs = [["Input, advanced HD", hours * 0.85], ["Output, HD, North America", viewerHours * 0.072]];
  // LiveKit counts every connected person's minutes, but only traffic to viewers. The free plan allows 100 connections at once.
  const minutes = (hours + viewerHours) * 60;
  const free = minutes <= 5000 && deliveredGb <= 50 && viewers + 1 <= 100;
  const livekit = free ? [["Free plan", 0]] : [["Ship plan", 50], ["Minutes above 150,000", Math.max(0, minutes - 150_000) * 0.0005], ["Traffic above 250 GB", Math.max(0, deliveredGb - 250) * 0.12]];
  const own = [["Server you entered", serverPrice], ["Traffic at the price you entered", deliveredGb * trafficPrice]];
  const option = (name, parts, missing) => ({ name, parts, total: parts.reduce((sum, [, amount]) => sum + amount, 0), missing });
  return {
    viewerHours, deliveredGb,
    options: [
      option("Cloudflare Stream", cloudflare, "Stored minutes are paid in advance in blocks of 1,000, so a small bill can be higher."),
      option("AWS IVS, low latency", ivs, "Uses the price of the first 10,000 viewer hours for all of them. Recording is extra."),
      option("LiveKit Cloud", livekit, "Recording and other formats are extra."),
      option("Your own server", own, "Your time, a second server and delivery far away are not included. One server may not be enough.")
    ]
  };
}
