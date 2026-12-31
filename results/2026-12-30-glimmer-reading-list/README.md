# Glimmer 1.5 30B on the reading list app, 2026-12-30

This is one run of the [reading list app benchmark](../../benchmarks/reading-list-app/).

The model was a compressed local copy, at most about 3.5 bits per weight, on an RX 9070 with 16 GB. It ran in Hermes. The reasoning effort wasn't recorded.

| Step | Result |
|---|---|
| Basic app | It worked in use. Search, add, delete and restart weren't checked independently. |
| 3D shelf | It worked, with six problems. |
| Fix round 1 | Four of the six were fixed. The report said all six were. |
| Fix round 2 | The fan of volumes and the phone buttons were fixed. The report said everything was. |
| Paint | Not run |

These problems are still in the [saved code](app/):

- At 1280px, Frieren first appears about 210px right of its cover and 90px above it. The report said 0.0px.
- If the grid was scrolled down 700px, the books land 700px away from their covers.
- A series with one book is cut off by about 19px at the top and bottom at 1280px, and by about 8px at the top on a phone.
- The Add button doesn't turn off or say "Adding…" after a click. This comes from reading the code.

Glimmer found the right cause of most ordinary bugs. It was weak at precise 3D work and at checking its own results. No other model has run these prompts yet, so there is nothing to compare it with.

To open the app, run `python3 app.py` in `app/` and go to `http://127.0.0.1:8799`. It starts with an empty list. The code is as Glimmer left it. I left out its test scripts, which had local paths in them, and its screenshots, which show manga covers.
