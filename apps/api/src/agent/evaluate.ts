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

const experiment = await evaluate(async (inputs) => {
  const question = inputs.question;
  if (typeof question !== "string" || !question.trim()) {
    throw new Error("Each example needs an input named question.");
  }

  let answer = "";
  const tools: string[] = [];
  const failures: string[] = [];
  for await (const event of runTurn({
    userId: `eval-${randomUUID()}`,
    chatId: randomUUID(),
    messages: [],
    text: question,
    signal: AbortSignal.timeout(60_000),
  })) {
    if (event.type === "tool" && event.status === "failed") failures.push(event.name);
    if (event.type === "delta") answer += event.text;
    if (event.type === "tool" && event.status === "completed") tools.push(event.name);
  }
  return { answer, tools, failures };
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
    ({ outputs }: EvaluationRow) => ({
      key: "no_tool_errors",
      score: Number(Array.isArray(outputs.failures) && outputs.failures.length === 0),
    }),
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

if (!experiment.results.length) throw new Error("The evaluation dataset is empty.");
for (const row of experiment.results) {
  const scores = row.evaluationResults.results.map(({ key, score }) => [key, score]);
  console.log(Object.fromEntries(scores));
  if (row.run.error || scores.length !== 3 || scores.some(([, score]) => score !== 1)) process.exitCode = 1;
}
