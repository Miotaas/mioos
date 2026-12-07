import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { NodeType, Priority, TaskStatus, GoalStatus, NodeStatus } from "@/types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const NODE_COLORS: Record<NodeType, string> = {
  project: "#315843",
  idea: "#795064",
  task: "#315843",
  goal: "#37654d",
  note: "#86541f",
  person: "#475d4d",
  workflow: "#315843",
  decision: "#983e34",
  problem: "#8d402d",
  roadmap: "#14b8a6",
  system: "#315843",
};

export const NODE_ICONS: Record<NodeType, string> = {
  project: "folder",
  idea: "lightbulb",
  task: "check-square",
  goal: "target",
  note: "file-text",
  person: "user",
  workflow: "git-branch",
  decision: "git-merge",
  problem: "alert-triangle",
  roadmap: "map",
  system: "cpu",
};

export const STATUS_COLORS: Record<NodeStatus, string> = {
  inbox: "#535f54",
  active: "#37654d",
  blocked: "#983e34",
  done: "#315843",
  archived: "#5a665b",
};

export const PRIORITY_COLORS: Record<Priority, string> = {
  low: "#535f54",
  medium: "#86541f",
  high: "#8d402d",
  urgent: "#983e34",
};

export const TASK_STATUS_COLORS: Record<TaskStatus, string> = {
  todo: "#535f54",
  in_progress: "#315843",
  blocked: "#983e34",
  done: "#37654d",
  cancelled: "#5a665b",
};

export const GOAL_STATUS_COLORS: Record<GoalStatus, string> = {
  active: "#37654d",
  achieved: "#315843",
  abandoned: "#5a665b",
  paused: "#86541f",
};

export function formatDate(date: string | Date | null | undefined): string {
  if (!date) return "";
  const d = new Date(date);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function formatRelativeDate(date: string | Date | null | undefined): string {
  if (!date) return "";
  const d = new Date(date);
  const now = new Date();
  const diff = now.getTime() - d.getTime();
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.floor(days / 7)}w ago`;
  return formatDate(d);
}

export function truncate(str: string, length = 100): string {
  if (str.length <= length) return str;
  return str.slice(0, length) + "…";
}
