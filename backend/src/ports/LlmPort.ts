export type Prompt = {
  system: string;
  history: string[];
  answers: string[];
  tools: string[];
  summary: string;
};
export interface LlmPort {
  complete(
    request: Prompt,
  ): Promise<{
    result: unknown;
    input: number;
    output: number;
    model: string;
    cost: number;
  }>;
}
