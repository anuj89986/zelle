export type Delivery = {
  channel: string;
  to: string;
  text: string;
  key: string;
  template?: string | undefined;
};
export interface MessagingPort {
  send(input: Delivery): Promise<{ id: string; cost: number }>;
  lead(id: string): Promise<Record<string, string>>;
}
