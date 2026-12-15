import { AIMessage, HumanMessage } from "@langchain/core/messages";
import { getGraph } from "./graph.ts";

export type AgentEvent =
  | { type: "delta"; text: string }
  | { type: "tool"; name: string; status: "started" | "completed" | "failed" };

type TurnInput = {
  userId: string;
  chatId: string;
  messages: Array<{ role: "user" | "assistant"; text: string }>;
  text: string;
  signal?: AbortSignal;
  source?: "text" | "voice";
};

// Both HTTP text chat and the voice worker consume this stream of plain events.
export async function* runTurn(input: TurnInput): AsyncGenerator<AgentEvent> {
  const messages = input.messages.map(({ role, text }) =>
    role === "assistant" ? new AIMessage(text) : new HumanMessage(text),
  );
  messages.push(new HumanMessage(input.text));
  const stream = await getGraph().stream({
    userId: input.userId,
    question: input.text,
    messages,
  }, {
    streamMode: ["messages", "tools"],
    signal: input.signal,
    metadata: { chatId: input.chatId, source: input.source ?? "text" },
  });

  for await (const [mode, event] of stream) {
    if (mode === "messages") {
      const [message, metadata] = event;
      if (metadata.langgraph_node === "answer" && message.text) {
        yield { type: "delta", text: message.text };
      }
    } else if (event.event === "on_tool_start") {
      yield { type: "tool", name: event.name, status: "started" };
    } else if (event.event === "on_tool_end" || event.event === "on_tool_error") {
      yield { type: "tool", name: event.name, status: event.event === "on_tool_error" ? "failed" : "completed" };
    }
  }
}
