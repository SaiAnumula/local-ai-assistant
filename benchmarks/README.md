# Benchmarks

| Suite | What it measures | Run instructions |
|---|---|---|
| Ollama baseline | Decode, prefill, context recall, simulated tool calls, and calendar JSON | [Ollama scripts](../scripts/README.md) |
| Everyday conversation v1 | Response quality and continuity across 16 turns | [Conversation benchmark](everyday-convo-v1/) |
| Hermes read-only workflows | Evidence, tool choice, retries, and stopping behavior across 14 turns | [Hermes benchmark](hermes-readonly/) |
| Reading list app | Building a web app from prompts, fixing its bugs, and reporting results accurately | [App benchmark](reading-list-app/) |

[Model results](model-results.md) summarizes the runs. The [results index](../results/) links to dated measurements. The [historical six-case Hermes suite](reliability-suite.md) has a separate runner that used a real calendar.
