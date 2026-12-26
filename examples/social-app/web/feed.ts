// Shows the newest posts and sends new ones to the server.
export async function loadFeed(): Promise<unknown[]> {
  const response = await fetch("/api/posts?limit=20");
  return response.json();
}

export async function publish(text: string): Promise<void> {
  await fetch("/api/posts", { method: "POST", body: JSON.stringify({ text }) });
}
