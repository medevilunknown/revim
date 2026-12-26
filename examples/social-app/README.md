# Example social app

A small, deliberately unfinished social app used to test and demonstrate Revim. It is read, never run.

The browser code calls an Express API, which stores posts in the tables declared under `db/migrations`. The map in `architecture.revim` carries a product vision with requirements in several states: one fails (nothing refuses an empty post), some have code that nobody has confirmed, one is only suggested, and live streaming does not exist at all.
