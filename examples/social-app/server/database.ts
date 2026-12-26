// The one connection pool that all queries share.
import { Pool } from "pg";

export const database = new Pool();
