import { emergencyStopRefusal } from "@/lib/governance/emergency-stop";
/**
 * POST /api/runtime/trigger
 *
 * Runs a single runtime loop iteration.
 * Used by Vercel cron or external schedulers when a persistent worker isn't running.
 *
 * Example vercel.json cron:
 *   { "crons": [{ "path": "/api/runtime/trigger", "schedule": "0 * * * *" }] }
 */
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { runDueSchedules } from "@/lib/scheduleRunner";
import { evaluateObjectives } from "@/lib/workforce/objective-evaluator";
import { processPendingHandoffs } from "@/lib/workforce/handoff-executor";
import { processUnprocessedSignals } from "@/lib/intelligence/signal-processor";
import { processQueue } from "@/runtime/runtime-queue";
import { runAutonomousWorkforce } from "@/lib/workforce/autonomous-engine";

export async function POST() {
  const refusal = await emergencyStopRefusal();
  if (refusal) return refusal;
  const start = Date.now();

  try {
    const [schedules, queue, handoffs, objectives, signals, teamWork] = await Promise.allSettled([
      runDueSchedules(),
      processQueue(),
      processPendingHandoffs(),
      evaluateObjectives(),
      processUnprocessedSignals(),
      runAutonomousWorkforce(),
    ]);

    // Update heartbeat via RuntimeState
    await prisma.runtimeState.upsert({
      where:  { key: "runtime:heartbeat" },
      create: { key: "runtime:heartbeat", value: new Date().toISOString() },
      update: { value: new Date().toISOString() },
    });

    const elapsed = Date.now() - start;

    return NextResponse.json({
      ok:      true,
      elapsed,
      schedules: schedules.status === "fulfilled" ? schedules.value : { error: String((schedules as PromiseRejectedResult).reason) },
      queue:     queue.status     === "fulfilled" ? queue.value     : { error: String((queue as PromiseRejectedResult).reason) },
      handoffs:  handoffs.status  === "fulfilled" ? handoffs.value  : { error: String((handoffs as PromiseRejectedResult).reason) },
      objectives:objectives.status=== "fulfilled" ? objectives.value: { error: String((objectives as PromiseRejectedResult).reason) },
      signals:   signals.status   === "fulfilled" ? signals.value   : { error: String((signals as PromiseRejectedResult).reason) },
      teamWork:  teamWork.status  === "fulfilled" ? teamWork.value  : { error: String((teamWork as PromiseRejectedResult).reason) },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
