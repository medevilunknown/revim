// Finds people by id.
import { database } from "./database.js";

export const findUser = (id: string) => database.query("SELECT id, name FROM users WHERE id = $1", [id]);
