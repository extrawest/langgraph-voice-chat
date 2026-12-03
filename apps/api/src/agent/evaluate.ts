import { randomUUID } from "node:crypto";
import { evaluate } from "langsmith/evaluation";
import { requireEnv } from "../config.ts";
import { runTurn } from "./run-turn.ts";

const dataset = requireEnv("LANGSMITH_EVAL_DATASET");
requireEnv("LANGSMITH_API_KEY");

type EvaluationRow = {
  outputs: Record<string, unknown>;
  referenceOutputs?: Record<string, unknown>;
};

await evaluate(async (inputs) => {
  const question = inputs.question;
  if (typeof question !== "string" || !question.trim()) {
    throw new Error("Each example needs an input named question.");
  }

  let answer = "";
  const tools: string[] = [];
  for await (const event of runTurn({
    userId: `eval-${randomUUID()}`,
    chatId: randomUUID(),
    messages: [],
    text: question,
    signal: AbortSignal.timeout(60_000),
  })) {
    if (event.type === "delta") answer += event.text;
    if (event.type === "tool" && event.status === "completed") tools.push(event.name);
  }
  return { answer, tools };
}, {
  data: dataset,
  experimentPrefix: "chat-graph",
  maxConcurrency: 1,
  evaluators: [
    ({ outputs, referenceOutputs }: EvaluationRow) => {
      const expected = referenceOutputs?.answerContains;
      const answer = typeof outputs.answer === "string" ? outputs.answer.toLowerCase() : "";
      return {
        key: "answer_contains",
        score: typeof expected === "string" && expected.trim() !== ""
          ? Number(answer.includes(expected.trim().toLowerCase()))
          : Number(answer.trim() !== ""),
      };
    },
    ({ outputs, referenceOutputs }: EvaluationRow) => {
      const expected = referenceOutputs?.tool;
      const tools: unknown[] = Array.isArray(outputs.tools) ? outputs.tools : [];
      return {
        key: "tool_choice",
        score: Number(typeof expected === "string" && expected ? tools.includes(expected) : tools.length === 0),
      };
    },
  ],
});
