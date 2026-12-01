# Hermes read-only workflow benchmark

Twelve synthetic investigations span 14 turns. The cases check evidence freshness, corrected targets, transient failures, access denial, and when to stop calling tools. The runner registers fixture tools that return canned records. The change tool returns a read-only error.

Run the fixture and scoring self-test with standard Python.

```sh
python3 benchmarks/hermes-readonly/run.py --self-test
```

For model testing, set `HERMES_SOURCE` to a compatible Hermes checkout and use its Python environment. Set `MODEL_ID` to the ID advertised by your local OpenAI-compatible model server. Configure the server for the requested context before starting.

```sh
python3 benchmarks/hermes-readonly/run.py --hermes-source "$HERMES_SOURCE" \
  --base-url http://127.0.0.1:8080/v1 --model "$MODEL_ID" \
  --context 32768 --output results/raw/hermes-run
python3 benchmarks/hermes-readonly/score.py results/raw/hermes-run
```

Use a new output directory for each run. The runner creates a temporary-profile layout inside that directory. Keep the output local because it includes answers, tool traces, and runtime files. The optional Pi adapter uses the lockfile in [pi-deps](pi-deps). Run `npm ci --prefix benchmarks/hermes-readonly/pi-deps` before adding `--pi` to a loopback run.

The runner scores workflow checks. For factual scores, compare each final answer with the expected evidence in [cases.json](cases.json) and record one JSON object per line in `review.jsonl`. Each row needs the matching `case` and `turn`, a boolean `answer_pass`, and a `review_note`. A full pass requires both the workflow checks and the answer review.
