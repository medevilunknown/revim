// Registers every HTTP route of the app.
import express from "express";
import { createPost, newestPosts } from "./posts.js";
import { findUser } from "./users.js";

export const app = express();
app.get("/api/posts", async (_request, response) => response.json(await newestPosts()));
app.post("/api/posts", async (request, response) => response.json(await createPost(request.body)));
app.get("/api/users/:id", async (request, response) => response.json(await findUser(request.params.id)));
