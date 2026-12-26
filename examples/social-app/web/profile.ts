// Shows one person and lets a reader follow them.
import { loadFeed } from "./feed.js";

export async function loadProfile(id: string): Promise<unknown> {
  const response = await fetch(`/api/users/${id}`);
  return { person: await response.json(), posts: await loadFeed() };
}
