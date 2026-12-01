# Bonsai and Inkling on the RX 9070

These measurements come from late-November local runs on an i5-13600KF with 24 GB DDR4 and an RX 9070 with 16 GB VRAM. The conversation and Hermes fixtures are in [benchmarks](../../benchmarks). Results below use the original run records. Context, quantization, and reasoning settings vary by row.

## Bonsai 2.5 27B conversation

| Configuration | Visible replies | Output-cap hits | Median turn | Median decode |
|---|---:|---:|---:|---:|
| Q2_0 stock, MTP inactive | 12/16 | 6/16 | 15.53 s | 55.04 tok/s |
| PTQ1_0 Vulkan MTP, xhigh | 9/16 | 8/16 | 15.06 s | 62.75 tok/s |
| PTQ1_0 Vulkan MTP, medium | 13/16 | 11/16 | 15.72 s | 64.36 tok/s |
| PTQ1_0 Vulkan MTP, medium with a 512-token thinking budget | 16/16 | 6/16 | 15.95 s | 62.78 tok/s |

The stock run returned four blank replies and two partial replies. The conversation runs recorded timings and completion behavior. They have no comparable blinded quality grade.

## Hermes workflow

| Configuration | Full passes | Factual answers | Median turn |
|---|---:|---:|---:|
| Bonsai PTQ1_0, three-token MTP, medium with 512-token thinking budget, 32K | 8/14 | 14/14 | 8.22 s |
| Bonsai PTQ1_0, one-token MTP, 32K | 6/14 | 13/14 | 9.79 s |
| Ornith 1.5 35B Apex Compact, PolyStrata HIP, 32K | 4/14 | 12/14 | 7.85 s |
| Inkling 2 Mini IQ3, 32K | 2/14 | 11/14 | 11.84 s |
| Inkling 2 Mini IQ3, 64K | 0/14 | 11/14 | 15.71 s |
| Inkling 2 Mini Q2, PolyStrata HIP | 0/14 | Ungraded | 12.50 s |

In the separate four-turn Hermes/Pi experiment, both paths completed all four conversations and passed zero workflow checks. Native Hermes used 11 tool calls with a median turn of 16.315 s. Pi used nine calls with a median of 12.737 s.

## Bonsai MTP speed probes

With thinking off, one-token MTP raised median decode from 63.30 to 82.25 tok/s and reduced median wall time from 6.39 to 5.03 s. In a separate depth comparison, one, two, and three draft tokens reached median decode of 83.57, 86.64, and 68.48 tok/s. Draft acceptance was 72.3%, 58.9%, and 49.2%. The one- and two-token profiles scored 2/4 and 0/4 in the small workflow follow-up.

## Inkling long-context retrieval

| Configuration | Processed input | Exact facts | Cold first token | Cold prefill | Decode |
|---|---:|---:|---:|---:|---:|
| Inkling 2 Mini Q2, PolyStrata HIP | 194,592 | 3/3 | 281.88 s | 691.2 tok/s | 26.7 tok/s |
| Inkling 2 Mini UD-Q2_K_XL, Unsloth Vulkan | 129,052 | 3/3 | 864.53 s | 149.35 tok/s | 33.92 tok/s |

The HIP run also recovered all three facts at 63,512 and 260,132 input tokens. Reusing the 194,592-token prefix brought first-token latency to 1.33 s. These probes measure retrieval of planted facts.
