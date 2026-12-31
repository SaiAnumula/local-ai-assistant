# Reading list app benchmark

Can a model build a small web app from scratch, add a 3D view, and fix the bugs that turn up? The app tracks manga and novels, with a Python and SQLite server and a plain HTML, CSS and JavaScript page.

## Run it

1. Give the model an empty folder and terminal access. Keep it away from earlier results.
2. Send the [prompts](prompts.md) in order, in one chat. Change the folder names in the first one.
3. After each step, run the checks below yourself on a copy of the app and its database. Don't rely on the model's report.
4. The fix prompts describe bugs in Glimmer's code. For another model, describe the bugs you find in its code and allow at most three rounds.
5. Save the final code without `data/` in a dated folder under [results](../../results/).

## Checks

Use 1280x800 and 390x844, and measure positions in screen pixels.

- Search, add, edit, +1 and delete work, and the data survives a restart.
- After +1 on the shelf, opening and saving the same series in the grid keeps the new volume.
- One swipe with real touch events moves one book and doesn't pick it up. A tap does.
- Resizing the window while nothing moves doesn't blank the shelf.
- In the first painted frame, each book is within 10px of its own cover. It lands within 10px on the way back too, including when the grid was scrolled.
- A picked-up book fits inside the canvas and outside the info panel. Check a series with one book and a series with several.
- A tilted book is straight again after it goes back.
- The model's report matches what you measured.

## Results

- [Glimmer 1.5 30B, 2026-12-30](../../results/2026-12-30-glimmer-reading-list/)
