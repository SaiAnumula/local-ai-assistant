# Results

These folders contain selected benchmark data. Each dated folder has a README that explains its files and limits.

| Folder | Hardware | Contents |
|---|---|---|
| [`2026-12-30-glimmer-reading-list/`](2026-12-30-glimmer-reading-list/) | RX 9070 16 GB | Glimmer 1.5 30B building a reading list web app, with the code it wrote |
| [`2026-12-04-qwen4/`](2026-12-04-qwen4/) | i5-13600KF, RX 9070 16 GB, 24 GB DDR4 | Qwen4 35B-A3B IQ4_XS 128K MTP screening, 116K retrieval, conversation scores, and CPU vision check |
| [`2026-11-29-local-models/`](2026-11-29-local-models/) | i5-13600KF, RX 9070 16 GB, 24 GB DDR4 | Bonsai and Inkling conversation, workflow, MTP, and context measurements |
| [`2026-11-03-24gb/`](2026-11-03-24gb/) | i5-13600KF, RX 9070 16 GB, 24 GB DDR4 | Throughput, synthetic checks, Hermes agent results, production fit, and sanitized resource samples |

The harness writes new runs to `results/raw/`. Git ignores that folder until results have been reviewed.

Published files contain benchmark measurements, pass or fail results, and tool sequences. They exclude prompts, generated responses, real account data, local paths, usernames, process IDs, credentials, and private configuration. The reading list app folder is the exception, because it includes the code the model generated.
