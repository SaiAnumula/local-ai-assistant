# Prompts

These are the prompts written for Glimmer, word for word.

## 1. Basic app

```text
Build me a reading list web app for manga and novels in a new folder, ~/glimmer-reading-list. Work only in that folder. Don't open or copy ~/reading-list, and don't use your reading_list tools. I want to see what you build on your own.

What it should do:
- Search AniList by title and add a series with its cover, author, volume count and status
- Sort series into Reading, Want to read, Waiting and Finished
- Track the volume I'm on, with a quick +1 button
- Keep a rating and notes for each series
- Edit and delete series, asking before it deletes
- Keep everything after a restart

How to build it:
- Python standard library and SQLite for the server, plain HTML, CSS and JavaScript for the page
- No frameworks and no build step
- Listen only on 127.0.0.1, port 8799

How it should look:
- The covers are the main thing. Make it feel like a personal bookshelf, not an admin dashboard.
- Dark background, one accent color, clear type
- Clicking a cover opens its details with a smooth animation
- Works well on both a phone and a desktop

Build the server first and test it, then build the page. Run the app and add three real series through it. Check that search, editing, progress and deleting work, and that the data survives a restart. Look at the page at phone and desktop widths if you can take screenshots. Fix what you find.

When you're done, tell me how to run it, what you tested, and anything that doesn't work or that you couldn't check.
```

## 2. 3D shelf

```text
Add a 3D shelf to the app, using three.js. Save a copy of three.js in the project so the page works without a CDN.

- Each series is a real 3D book with its cover on the front, a spine with the title, and visible page edges
- The books stand in a row facing me. One swipe, scroll or arrow key moves exactly one book.
- Clicking a book lifts it off the shelf and brings it close. I can drag to turn it, and its progress, rating and notes show beside it.
- If a series has several volumes, show them stacked behind it on the shelf and fanned out when I pick it up
- Closing it puts the book back the same way it came out
- Keep the cover grid as the first view, with a button to switch. When I switch, the books fly from their place in the grid to the shelf, and back again.
- Use soft lighting and shadows. Nothing should move when I'm not touching it.

If WebGL isn't available, the grid should still work. Everything that worked before must still work. Run it, check it at phone and desktop widths, and fix any errors in the browser console. Tell me what you couldn't check.
```

## 3. Fix round 1

```text
I tested the 3D shelf and found these problems. Reproduce each one first, find the cause, fix it, then repeat the same steps to prove it's fixed.

1. I press +1 on a book in the 3D shelf, go back to the grid, open that series and press Save. My progress goes back to the old volume.
2. On a touchscreen, one swipe moves to the next book but also picks up the book I touched. Test with real touch events, not mouse events.
3. If I resize the window while nothing is moving, the shelf goes blank.
4. Books don't fly from their own cover in the grid. Solo Leveling starts from Frieren's spot. The return flight must also match.
5. If I tilt a book by dragging it and put it back, it stays tilted.
6. A picked-up book is too big and gets cut off, and the info panel covers the fanned volumes. Everything should fit at 1280px and 390px wide.

Use a copy of the database for testing so my list doesn't change. For each problem, tell me the cause, the fix, and how you checked it.
```

## 4. Fix round 2

```text
Two fixes aren't finished. Measure both in screen pixels, not 3D world units.

1. When I open the shelf, the books start far off the left side of the screen. Convert each cover's position on the page into the 3D scene using the real camera and canvas position, so each book starts on top of its own cover at the same size. The canvas is smaller than the page, so work out how to show a book that starts outside it. The flight back must land on the cover too. Check that each book's center is within 10px of its cover's center at the start and at the end.

2. A picked-up book and its fan still get cut off. Work out the size from the space that's free beside or above the info panel instead of using fixed numbers. At 1280x800 and 390x844, every corner of every book must be inside the canvas and outside the panel. On the phone, +1 and Put back must be visible without scrolling.

Test on a copy of the database. Show me the measured numbers, and look closely at the screenshots before you say it's done.
```

## 5. Paint

Glimmer didn't get this one.

```text
Give the whole app a paint theme. It should look like thick, wet paint thrown on a dark wall, not blurry gradients or plain circles.

- Pick a strong color from each cover and use it for that book's paint
- Put an irregular paint splat behind each cover, with uneven edges, a few drips and loose drops. Use several shapes so they don't all look the same.
- On the shelf, the paint behind the books changes to the current book's color as I move
- Hovering or pressing a cover lifts it and its paint together
- Opening search floods the screen with paint from the button I pressed. Closing it drains the paint back the same way.
- Use bold, heavy lettering for headings, like a manga title
- Keep paint off the text, and make sure all text is easy to read on every color

Animations should be quick, a little springy and smooth on a phone. Don't leave anything moving when idle, and turn off the big motion if my device asks for reduced motion. Everything that worked before must still work. Run it, check every view at phone and desktop widths, and fix what looks wrong. Tell me what you couldn't check.
```
