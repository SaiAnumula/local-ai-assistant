#!/usr/bin/env python3
"""Run the everyday-convo-v1 conversational benchmark against an OpenAI-compatible server."""

from __future__ import annotations

import argparse
import json
import re
import statistics
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

SLOP_PATTERNS = [
    r"\bgreat question\b",
    r"\bthat's a great\b",
    r"\bcertainly!\b",
    r"\babsolutely!\b",
    r"\bdelve\b",
    r"\btapestry\b",
    r"\bit's worth noting\b",
    r"\bit is worth noting\b",
    r"\bin conclusion\b",
    r"\bas an ai\b",
    r"\bi completely understand\b",
    r"\bnavigat(e|ing) this\b",
    r"\bhere's a breakdown\b",
    r"\bfostering\b",
    r"\bresonate(s|d)? deeply\b",
]


def strip_think_tags(text: str) -> tuple[str, str]:
    """Separate <think>...</think> blocks if a server embeds them in content."""
    thinks = re.findall(r"<think>(.*?)</think>", text, flags=re.DOTALL)
    cleaned = re.sub(r"<think>.*?</think>", "", text, flags=re.DOTALL).strip()
    return cleaned, "\n".join(t.strip() for t in thinks).strip()


def style_metrics(text: str) -> dict:
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    words = text.split()
    bullet_lines = sum(
        1 for ln in lines if re.match(r"^([-*•]|\d+[.)])\s+", ln)
    )
    heading_lines = sum(1 for ln in lines if re.match(r"^#{1,6}\s+", ln))
    bold_spans = len(re.findall(r"\*\*[^*]+\*\*", text))
    lower = text.lower()
    slop_hits = [
        pat for pat in SLOP_PATTERNS if re.search(pat, lower)
    ]
    return {
        "words": len(words),
        "chars": len(text),
        "lines": len(lines),
        "bullet_lines": bullet_lines,
        "heading_lines": heading_lines,
        "bold_spans": bold_spans,
        "slop_hits": slop_hits,
    }


def call_chat(
    base_url: str,
    model: str,
    messages: list[dict],
    max_tokens: int,
    temperature: float,
    timeout: int,
    extra_body: dict | None = None,
) -> dict:
    url = base_url.rstrip("/") + "/chat/completions"
    payload = {
        "model": model,
        "messages": messages,
        "max_tokens": max_tokens,
        "temperature": temperature,
        "stream": False,
    }
    if extra_body:
        payload.update(extra_body)
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    t0 = time.perf_counter()
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8")
    elapsed = time.perf_counter() - t0
    body = json.loads(raw)
    choice = body["choices"][0]
    msg = choice["message"]
    content_raw = msg.get("content") or ""
    reasoning = msg.get("reasoning_content") or msg.get("reasoning") or ""
    content, embedded_think = strip_think_tags(content_raw)
    if embedded_think and not reasoning:
        reasoning = embedded_think
    usage = body.get("usage") or {}
    timings = body.get("timings") or {}
    comp_tokens = usage.get("completion_tokens")
    prompt_tokens = usage.get("prompt_tokens")
    gen_tps = timings.get("predicted_per_second")
    if gen_tps is None and comp_tokens and elapsed > 0:
        gen_tps = round(comp_tokens / elapsed, 2)
    return {
        "content": content,
        "reasoning": reasoning,
        "finish_reason": choice.get("finish_reason"),
        "elapsed_s": round(elapsed, 3),
        "prompt_tokens": prompt_tokens,
        "completion_tokens": comp_tokens,
        "gen_tps_est": round(gen_tps, 2) if gen_tps is not None else None,
        "prompt_tps": round(timings["prompt_per_second"], 2)
        if timings.get("prompt_per_second") is not None
        else None,
        "style": style_metrics(content),
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--scenarios", default=str(Path(__file__).with_name("scenarios.json")))
    ap.add_argument("--base-url", required=True)
    ap.add_argument("--model", required=True)
    ap.add_argument("--label", required=True)
    ap.add_argument("--output", required=True)
    ap.add_argument("--max-tokens", type=int, default=1024)
    ap.add_argument("--temperature", type=float, default=0.7)
    ap.add_argument("--timeout", type=int, default=180)
    ap.add_argument("--extra-body", default=None, help="JSON dict merged into request body")
    args = ap.parse_args()

    suite = json.loads(Path(args.scenarios).read_text())
    extra_body = json.loads(args.extra_body) if args.extra_body else None

    out_path = Path(args.output)
    out_path.parent.mkdir(parents=True, exist_ok=True)

    results = []
    all_elapsed = []
    all_tps = []
    total_slop = 0
    total_bullets = 0
    total_words = 0

    for sc in suite["scenarios"]:
        messages = [{"role": "system", "content": suite["system_prompt"]}]
        sc_turns = []
        for idx, user_text in enumerate(sc["turns"], start=1):
            messages.append({"role": "user", "content": user_text})
            print(f"[{args.label}] {sc['id']} turn {idx}/{len(sc['turns'])}...", flush=True)
            try:
                res = call_chat(
                    args.base_url,
                    args.model,
                    messages,
                    args.max_tokens,
                    args.temperature,
                    args.timeout,
                    extra_body=extra_body,
                )
            except Exception as exc:
                print(f"  ERROR: {exc}", file=sys.stderr, flush=True)
                res = {
                    "content": "",
                    "reasoning": "",
                    "error": str(exc),
                    "elapsed_s": None,
                    "style": style_metrics(""),
                }
            messages.append({"role": "assistant", "content": res["content"]})
            sc_turns.append({"turn": idx, "user": user_text, **res})
            if res.get("elapsed_s") is not None:
                all_elapsed.append(res["elapsed_s"])
            if res.get("gen_tps_est") is not None:
                all_tps.append(res["gen_tps_est"])
            total_slop += len(res["style"]["slop_hits"])
            total_bullets += res["style"]["bullet_lines"]
            total_words += res["style"]["words"]
            print(
                f"  done in {res.get('elapsed_s')}s | {res['style']['words']} words | "
                f"tps={res.get('gen_tps_est')} | bullets={res['style']['bullet_lines']} | "
                f"slop={len(res['style']['slop_hits'])}",
                flush=True,
            )
        results.append(
            {
                "id": sc["id"],
                "category": sc["category"],
                "evaluation_focus": sc["evaluation_focus"],
                "turns": sc_turns,
            }
        )

    summary = {
        "label": args.label,
        "model": args.model,
        "suite": suite["name"],
        "total_turns": sum(len(s["turns"]) for s in results),
        "completed_turns": sum(
            1 for s in results for t in s["turns"] if t.get("content") and not t.get("error")
        ),
        "median_turn_s": round(statistics.median(all_elapsed), 3) if all_elapsed else None,
        "median_gen_tps": round(statistics.median(all_tps), 2) if all_tps else None,
        "total_words": total_words,
        "avg_words_per_turn": round(total_words / max(1, len(all_elapsed)), 1),
        "total_bullet_lines": total_bullets,
        "total_slop_hits": total_slop,
        "scenarios": results,
    }
    out_path.write_text(json.dumps(summary, indent=2) + "\n")
    print(f"Saved {out_path}", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
