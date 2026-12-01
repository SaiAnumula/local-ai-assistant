# Everyday conversation v1

Ten synthetic conversations cover 16 turns. Each conversation starts with a fresh history. Follow-up turns keep the earlier messages. The cases test tone, continuity, plain-language explanations, and whether the assistant pushes back when warranted.

Start an OpenAI-compatible local model server, then run this from the repository root. Set `MODEL_ID` to the ID the server advertises.

```sh
python3 benchmarks/everyday-convo-v1/run_convo.py \
  --base-url http://127.0.0.1:8080/v1 --model "$MODEL_ID" \
  --label local-baseline --output results/raw/conversation.json
```

The output includes replies, wall time, token counts, and finish reasons. The script prefers server-reported decode speed. If the server omits it, the script estimates completion tokens per wall-clock second. Record which measurement the server supports before comparing runs.

[scenarios.json](scenarios.json) contains the original prompts and scoring rubric. For a quality review, hide model names and score each conversation on the five axes from 1 to 10. Average the axis scores across conversations and multiply by 10. The historical results used Gemini 4 Neon as judge. The runner collects replies and timings for review.
