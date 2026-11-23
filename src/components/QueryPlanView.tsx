import { useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  Clock,
  Database,
  GitFork,
  Layers,
} from "lucide-react";
import {
  formatDuration,
  type ExplainPlanRoot,
  type ExplainResult,
  type PlanNode,
} from "@/lib/tauri";

interface QueryPlanViewProps {
  explainResult: ExplainResult | null;
}

function sumBuffers(node: PlanNode): { hits: number; reads: number } {
  let hits = node["Shared Hit Blocks"] ?? 0;
  let reads = node["Shared Read Blocks"] ?? 0;
  for (const child of node.Plans ?? []) {
    const sub = sumBuffers(child);
    hits += sub.hits;
    reads += sub.reads;
  }
  return { hits, reads };
}

function PlanNodeCard({
  node,
  rootTimeMs,
  depth,
}: {
  node: PlanNode;
  rootTimeMs: number;
  depth: number;
}) {
  const [expanded, setExpanded] = useState(true);
  const children = node.Plans ?? [];
  const hasChildren = children.length > 0;

  const actualTime =
    (node["Actual Total Time"] ?? 0) * (node["Actual Loops"] ?? 1);
  const timeShare =
    rootTimeMs > 0 ? Math.min(100, (actualTime / rootTimeMs) * 100) : 0;

  const isSeqScan = node["Node Type"] === "Seq Scan";
  const sharedHit = node["Shared Hit Blocks"] ?? 0;
  const sharedRead = node["Shared Read Blocks"] ?? 0;

  const extraDetail =
    node["Index Cond"] ??
    node["Hash Cond"] ??
    node.Filter ??
    (node["Sort Key"] ? `Sort Key: ${node["Sort Key"].join(", ")}` : undefined);

  return (
    <div className="flex flex-col gap-1.5">
      <div
        className={`rounded-lg border p-3 text-xs transition ${
          isSeqScan
            ? "border-warning/60 bg-app"
            : "border-subtle bg-app hover:border-accent/50"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {hasChildren ? (
              <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                className="rounded p-0.5 text-muted hover:bg-elevated hover:text-primary"
              >
                {expanded ? (
                  <ChevronDown className="h-3.5 w-3.5" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5" />
                )}
              </button>
            ) : (
              <span className="w-4" />
            )}

            <span
              className={`rounded px-2 py-0.5 font-semibold ${
                isSeqScan
                  ? "bg-elevated text-warning"
                  : "bg-accent-soft text-accent-text"
              }`}
            >
              {node["Node Type"]}
            </span>

            {isSeqScan && (
              <span className="flex items-center gap-1 text-[11px] text-warning">
                <AlertTriangle className="h-3 w-3" />
                <span>Seq Scan</span>
              </span>
            )}

            {node["Relation Name"] && (
              <span className="font-mono text-primary">
                on {node["Relation Name"]}
                {node.Alias && node.Alias !== node["Relation Name"]
                  ? ` (${node.Alias})`
                  : ""}
              </span>
            )}

            {node["Index Name"] && (
              <span className="font-mono text-syntax-type">
                using {node["Index Name"]}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3 font-mono text-[11px] text-muted tabular-nums">
            {node["Actual Total Time"] !== undefined && (
              <span className="text-primary">
                {formatDuration(actualTime)} ({timeShare.toFixed(0)}%)
              </span>
            )}
            <span>
              rows: {node["Actual Rows"] ?? "?"} / est{" "}
              {node["Plan Rows"] ?? "?"}
            </span>
            {node["Total Cost"] !== undefined && (
              <span>cost: {node["Total Cost"].toFixed(1)}</span>
            )}
          </div>
        </div>

        {/* Time share bar */}
        {rootTimeMs > 0 && (
          <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-elevated">
            <div
              className={`h-full rounded-full ${
                isSeqScan ? "bg-warning" : "bg-accent"
              }`}
              style={{ width: `${Math.max(2, timeShare)}%` }}
            />
          </div>
        )}

        {/* Buffers & Filters */}
        {(sharedHit > 0 || sharedRead > 0 || extraDetail) && (
          <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-muted">
            {(sharedHit > 0 || sharedRead > 0) && (
              <span className="font-mono tabular-nums">
                buffers: hit={sharedHit} read={sharedRead}
              </span>
            )}
            {extraDetail && (
              <span className="truncate font-mono text-primary">
                {extraDetail}
              </span>
            )}
          </div>
        )}
      </div>

      {hasChildren && expanded && (
        <div
          className="ml-5 flex flex-col gap-1.5 border-l border-subtle pl-3"
          data-depth={depth + 1}
        >
          {children.map((child, idx) => (
            <PlanNodeCard
              key={`${child["Node Type"]}-${idx}`}
              node={child}
              rootTimeMs={rootTimeMs}
              depth={depth + 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function QueryPlanView({ explainResult }: QueryPlanViewProps) {
  if (!explainResult) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-xs text-muted">
        <GitFork className="h-5 w-5 text-accent-text" />
        <span>Click &ldquo;Explain&rdquo; in the SQL toolbar to inspect the execution plan.</span>
      </div>
    );
  }

  const rootArray = Array.isArray(explainResult.planJson)
    ? (explainResult.planJson as ExplainPlanRoot[])
    : [];
  const top = rootArray[0];
  const rootNode = top?.Plan;

  if (!rootNode) {
    return (
      <pre className="p-4 font-mono text-xs text-primary">
        {JSON.stringify(explainResult.planJson, null, 2)}
      </pre>
    );
  }

  const rootTimeMs =
    explainResult.actualExecutionTimeMs ??
    rootNode["Actual Total Time"] ??
    explainResult.executionTimeMs;
  const buffers = sumBuffers(rootNode);
  const totalBlocks = buffers.hits + buffers.reads;
  const cacheHitPct =
    totalBlocks > 0 ? ((buffers.hits / totalBlocks) * 100).toFixed(1) : "100.0";

  return (
    <div className="flex flex-col gap-4 p-4">
      {/* Summary Strip */}
      <div className="flex flex-wrap items-center gap-4 rounded-lg border border-subtle bg-app px-4 py-2.5 text-xs tabular-nums">
        <span className="flex items-center gap-1.5 text-primary">
          <Clock className="h-3.5 w-3.5 text-accent-text" />
          <span>
            Planning:{" "}
            {explainResult.planningTimeMs !== null
              ? formatDuration(explainResult.planningTimeMs)
              : "—"}
          </span>
        </span>
        <span className="flex items-center gap-1.5 text-primary">
          <Clock className="h-3.5 w-3.5 text-connected" />
          <span>
            Execution:{" "}
            {explainResult.actualExecutionTimeMs !== null
              ? formatDuration(explainResult.actualExecutionTimeMs)
              : formatDuration(explainResult.executionTimeMs)}
          </span>
        </span>
        <span className="flex items-center gap-1.5 text-muted">
          <Database className="h-3.5 w-3.5" />
          <span>
            Total Cost: {rootNode["Total Cost"]?.toFixed(1) ?? "—"}
          </span>
        </span>
        <span className="flex items-center gap-1.5 text-muted">
          <Layers className="h-3.5 w-3.5" />
          <span>
            Buffers: {buffers.hits} hit / {buffers.reads} read ({cacheHitPct}%
            cache hit)
          </span>
        </span>
      </div>

      {/* Node Tree */}
      <PlanNodeCard node={rootNode} rootTimeMs={rootTimeMs} depth={0} />
    </div>
  );
}
