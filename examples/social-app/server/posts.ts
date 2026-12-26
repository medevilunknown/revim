// Reads and writes posts.
import { database } from "./database.js";

export const newestPosts = () => database.query(
  `SELECT posts.id, posts.body, users.name FROM posts JOIN users ON users.id = posts.author_id ORDER BY posts.created_at DESC LIMIT 20`
);
export const createPost = (post: { author: string; text: string }) => database.query(
  "INSERT INTO posts (author_id, body) VALUES ($1, $2)", [post.author, post.text]
);
