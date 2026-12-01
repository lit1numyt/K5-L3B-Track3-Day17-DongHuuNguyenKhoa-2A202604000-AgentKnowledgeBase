"""Export the lab's real results into web/data.js for the demo page.

    python web/build_data.py        (run from the repo root, after the benchmark and graph build)
"""
from __future__ import annotations

import collections
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from kb import config, graph_rag                      # noqa: E402
from kb.benchmark import load_questions               # noqa: E402
from kb.crawl import load_pages                       # noqa: E402

SYSTEMS = ["closed_book", "flat", "agentic", "wiki", "graph", "hybrid"]


def mean(xs):
    xs = [x for x in xs if x is not None]
    return sum(xs) / len(xs) if xs else None


def read_rows(path):
    return [json.loads(l) for l in path.read_text().splitlines() if l.strip()]


def benchmark(rows):
    by = collections.defaultdict(list)
    for r in rows:
        by[r["system"]].append(r)
    systems = {}
    for s in SYSTEMS:
        rs = by[s]
        systems[s] = {"accuracy": mean(r["score"] for r in rs), "recall": mean(r["recall"] for r in rs),
                      "latency": mean(r["latency_s"] for r in rs), "calls": mean(r["calls"] for r in rs),
                      "tin": mean(r["input_tokens"] for r in rs), "tout": mean(r["output_tokens"] for r in rs),
                      "cost": mean(r["cost_usd"] for r in rs), "errors": sum(1 for r in rs if r["error"]),
                      "by_type": {t: mean(r["score"] for r in rs if r["type"] == t) for t in sorted({r["type"] for r in rs})}}
    return systems


def main():
    qs = load_questions()
    rows = read_rows(config.OUT / "bench_results.jsonl")
    v1 = read_rows(config.OUT / "bench_results_v1.jsonl") if (config.OUT / "bench_results_v1.jsonl").exists() else []
    costs = json.loads((config.OUT / "index_costs.json").read_text())
    pages = load_pages()
    g = graph_rag.graph()

    # ---- graph: semantic (llm) layer, with an id for every edge
    nodes, edge_id, edges = {}, {}, []
    for u, v, d in g.edges(data=True):
        if d.get("layer") != "llm":
            continue
        for n in (u, v):
            if n not in nodes:
                nodes[n] = {"id": n, "label": g.nodes[n].get("label", n), "type": g.nodes[n].get("type"), "deg": 0}
            nodes[n]["deg"] += 1
        key = (u, v, d["relation"], d.get("source"))
        if key not in edge_id:
            edge_id[key] = len(edges)
            edges.append({"id": len(edges), "from": u, "to": v, "rel": d["relation"], "src": d.get("source"),
                          "ev": d.get("evidence", "")})

    # ---- GraphRAG trace per question: seeds, reached pages, semantic edges inside the 2-hop subgraph
    trace = {}
    for q in qs:
        seeds = graph_rag.seeds(q["question"], g)
        vis, ed = graph_rag.expand(g, seeds, 2)
        _, used = graph_rag.textualize(g, q["question"], vis, ed)
        eids = sorted({edge_id[(u, v, d["relation"], d.get("source"))] for u, v, d in ed
                       if d.get("layer") == "llm" and (u, v, d["relation"], d.get("source")) in edge_id})
        trace[q["id"]] = {"seeds": [g.nodes[s].get("label", s) for s in seeds if s in g],
                          "seed_ids": [s for s in seeds if s in nodes], "pages": used,
                          "nodes": len(vis), "edges": len(ed), "llm_edges": eids[:150]}

    # ---- per-question explorer
    qrows = []
    for q in qs:
        entry = {"id": q["id"], "type": q["type"], "question": q["question"], "expected": q["expected"],
                 "gold": q["gold_pages"], "systems": {}}
        for s in SYSTEMS:
            r = next(x for x in rows if x["system"] == s and x["id"] == q["id"])
            entry["systems"][s] = {"score": r["score"], "recall": r["recall"], "answer": r["answer"][:900],
                                   "reason": r["reason"], "pages": r["pages"][:8], "steps": r.get("steps")}
        qrows.append(entry)

    sections = collections.Counter(p["section"] for p in pages)
    lint = [l[2:] for l in (config.WIKI_DIR / "_lint.md").read_text().splitlines() if l.startswith("- ")]
    data = {
        "corpus": {"pages": len(pages), "sections": sections.most_common(), "questions": len(qs),
                   "question_types": collections.Counter(q["type"] for q in qs).most_common()},
        "systems": benchmark(rows),
        "systems_v1": benchmark(v1) if v1 else None,
        "index_costs": costs,
        "graph": {"nodes": list(nodes.values()), "edges": edges, "total_nodes": g.number_of_nodes(),
                  "total_edges": g.number_of_edges(),
                  "layers": dict(collections.Counter(d["layer"] for *_, d in g.edges(data=True))),
                  "relations": dict(collections.Counter(d["relation"] for *_, d in g.edges(data=True)).most_common()),
                  "node_types": dict(collections.Counter(d.get("type") for _, d in g.nodes(data=True)).most_common())},
        "trace": trace, "questions": qrows, "lint": lint,
    }
    out = ROOT / "web" / "data.js"
    out.write_text("window.DATA = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n")
    print(f"wrote {out} ({out.stat().st_size // 1024} KB): {len(nodes)} nodes, {len(edges)} semantic edges")


if __name__ == "__main__":
    main()
