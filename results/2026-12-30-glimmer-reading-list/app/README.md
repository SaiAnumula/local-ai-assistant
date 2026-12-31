# Glimmer — Reading List

A personal manga & novel shelf. Python standard library + SQLite server,
plain HTML/CSS/JavaScript. No frameworks, no build step.

## Run

```bash
cd ~/glimmer-reading-list
python3 app.py
```

Then open http://127.0.0.1:8799 (listens on localhost only, port 8799).

Data is stored in `data/reading_list.db` and survives restarts.

## Features

- Search AniList by title (manga & novels only) and add with cover, author,
  volume count and publication status
- Four shelves: Reading, Want to read, Waiting, Finished
- Volume tracking with a +1 button on cards and in the detail view
- Star rating and notes per series
- Edit any field, or delete (asks for confirmation first)
- 3D shelf view (three.js r160 vendored in `static/vendor/three.module.js`,
  no CDN): real 3D books with cover, spine and page edges, volume stacks,
  arrow/swipe/scroll navigation, click to pick up and drag to turn.
  Falls back to the cover grid if WebGL is unavailable.