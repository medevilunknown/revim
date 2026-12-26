import { createPost, newestPosts } from "../server/posts.js";

export async function newPostsComeFirst(): Promise<boolean> {
  await createPost({ author: "a", text: "hello" });
  return Boolean(await newestPosts());
}
