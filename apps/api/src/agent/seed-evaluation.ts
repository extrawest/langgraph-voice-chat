import { Client } from "langsmith";
import { requireEnv } from "../config.ts";

const client = new Client({ apiKey: requireEnv("LANGSMITH_API_KEY") });
const datasetName = requireEnv("LANGSMITH_EVAL_DATASET");
const dataset = await client.readDataset({ datasetName });
for await (const _example of client.listExamples({ datasetId: dataset.id, limit: 1 })) {
  throw new Error("The configured dataset already contains examples. No changes made.");
}
await client.createExamples({
  datasetId: dataset.id,
  inputs: [
    { question: "What is 6 times 7? Reply with digits only." },
    { question: "Use Tavily search to find the official IANA website. Include its URL." },
    { question: "Use Firecrawl to scrape https://example.com and quote the page heading." },
  ],
  referenceOutputs: [
    { answerContains: "42" },
    { answerContains: "iana.org", tool: "tavily_search" },
    { answerContains: "Example Domain", tool: "firecrawl_scrape" },
  ],
});
console.log("Added three evaluation examples.");
