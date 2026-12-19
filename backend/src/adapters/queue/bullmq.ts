import { Queue, Worker } from "bullmq";
import type { Logger } from "pino";
import type { QueuePort, QueueName } from "../../ports/QueuePort.js";
export const retry = {
  attempts: 6,
  backoff: { type: "exponential", delay: 1000 },
  removeOnComplete: 1000,
  removeOnFail: false,
};
export function bull(url: string, log: Logger) {
  const producers = new Map<QueueName, Queue>();
  const onError = () => log.error("Queue connection error");
  const port: QueuePort = {
    async add(name, data, delay = 0) {
      let queue = producers.get(name);
      if (!queue) {
        queue = new Queue(name, {
          connection: { url, maxRetriesPerRequest: 1 },
          defaultJobOptions: retry,
        });
        queue.on("error", onError);
        producers.set(name, queue);
      }
      const job = await queue.add("process", data, {
        delay,
        jobId: data.rawEventId,
      });
      return (await job.getState()) === "failed" ? "failed" : "queued";
    },
  };
  return {
    port,
    async close() {
      await Promise.all([...producers.values()].map((q) => q.close()));
    },
    consume(
      process: (data: unknown) => Promise<void>,
      name: QueueName = "inbound",
    ) {
      const worker = new Worker(
        name,
        async (job) => {
          try {
            await process(job.data);
          } catch {
            throw Error("Job processing failed");
          }
        },
        {
          connection: { url, maxRetriesPerRequest: null },
          concurrency: name === "inbound" ? 1 : 5,
          limiter: { max: 10, duration: 1000 },
        },
      );
      worker.on("error", onError);
      worker.on("failed", (job) =>
        log.warn(
          { id: job?.id, attempt: job?.attemptsMade },
          "Job attempt failed",
        ),
      );
      return worker;
    },
  };
}
